"""
The money side of a rental. Stripe does the work; this decides how much and when.

    request   the renter's card is held for the rental price, not charged
    accept    the held amount is charged, and the site keeps it
    day after return    the owner is paid, minus the service fee
    cancel    before acceptance the hold is released; afterwards refund_due() applies
    damage    nothing is taken up front; an admin approves any charge to the saved card
    late      a fee for each day after the return date, approved and charged like damage

Callers lock the booking row first. Every call that moves money has an idempotency key, so
repeating a step that was cut off never moves the money twice.
"""
import os
from datetime import datetime, timedelta

import stripe

from src.models.user import db
from src.models.booking import Booking
from src.models.payment import Payment
from src.site_time import today

stripe.api_key = os.environ.get('STRIPE_SECRET_KEY', 'sk_test_placeholder')

# Banks release a card hold after about 7 days, so stop before that
REQUEST_HOURS = 24  # how long an owner has to answer
UNPAID_DAYS = 1
DAMAGE_REPORT_DAYS = 14
LATE_FEE_RATE = 1.5  # times the daily price, for each day after the return date
LATE_DAYS_MAX = Booking.LATE_DAYS_MAX


def late_daily_fee(daily_price):
    return round(daily_price * LATE_FEE_RATE, 2)


def read_fee_percent():
    """The site's share of each rental, taken from the owner's payout. RENTAL_FEE_PERCENT changes it."""
    percent = float(os.environ.get('RENTAL_FEE_PERCENT') or 8)
    if not 0 <= percent < 100:
        raise RuntimeError('RENTAL_FEE_PERCENT must be at least 0 and less than 100')
    return percent


RENTAL_FEE_PERCENT = read_fee_percent()


def read_fee_minimum():
    """The least a rental costs the owner, so card costs don't eat a small one. RENTAL_FEE_MINIMUM changes it."""
    minimum = float(os.environ.get('RENTAL_FEE_MINIMUM') or 5)
    if not 0 <= minimum < 1000:
        raise RuntimeError('RENTAL_FEE_MINIMUM must be at least 0 and less than 1000')
    return minimum


RENTAL_FEE_MINIMUM = read_fee_minimum()


class PaymentProblem(Exception):
    """A payment step that can't go ahead, with a message for the person"""


def to_cents(amount):
    """Stripe amounts are whole cents. Rounding matters: int(19.99 * 100) is 1998."""
    return int(round(amount * 100))


def fee_for(amount, percent, minimum=0):
    """The service fee on an amount. Never more than the amount itself."""
    return min(round(amount, 2), max(round(amount * percent / 100, 2), minimum))


def payout_after_fee(amount, percent, minimum=0):
    return round(amount - fee_for(amount, percent, minimum), 2)


def kept_amount(booking):
    """What is left of the rental price after refunds"""
    return round(booking.total_cost - (booking.refund_amount or 0), 2)


def service_fee(booking):
    """The site's share, at the fee in force when the booking was made"""
    percent = RENTAL_FEE_PERCENT if booking.fee_percent is None else booking.fee_percent
    return fee_for(kept_amount(booking), percent, booking.fee_minimum or 0)


def owner_payout(booking):
    return round(kept_amount(booking) - service_fee(booking), 2)


def record(booking, payment_type, amount, stripe_id):
    db.session.add(Payment(booking_id=booking.id, payment_type=payment_type, amount=amount,
                           stripe_payment_id=stripe_id, status='completed'))


# ---------- Holding and charging the card ----------

def customer_id(user):
    if not user.stripe_customer_id:
        user.stripe_customer_id = stripe.Customer.create(
            email=user.email, name=f'{user.first_name} {user.last_name}', metadata={'user_id': user.id},
            idempotency_key=f'customer-{user.id}-{int(user.created_at.timestamp())}').id
    return user.stripe_customer_id


def card_hold(booking):
    """The Stripe payment for a booking, or None if the renter never got that far"""
    return stripe.PaymentIntent.retrieve(booking.payment_intent_id) if booking.payment_intent_id else None


def start_hold(booking):
    """Start, or resume, holding the rental price on the renter's card"""
    intent = card_hold(booking)
    if intent and intent.status != 'canceled':
        return intent
    intent = stripe.PaymentIntent.create(
        amount=to_cents(booking.total_cost),
        currency='usd',
        capture_method='manual',
        payment_method_types=['card'],
        customer=customer_id(booking.renter),
        description=f'Rental #{booking.id}: {booking.equipment.name}',
        metadata={'booking_id': booking.id},
        # Save the card, so approved damage and late fees can be charged
        setup_future_usage='off_session')
    booking.payment_intent_id = intent.id
    return intent


def refuse_prepaid_card(booking, intent):
    """
    Let go of a held prepaid card, and return True. It may be empty by the time a damage or late charge is approved.
    The renter can then start again with another card. The caller commits.
    """
    if intent is None or intent.status != 'requires_capture' or not intent.payment_method:
        return False
    if stripe.PaymentMethod.retrieve(intent.payment_method).card.funding != 'prepaid':
        return False
    stripe.PaymentIntent.cancel(intent.id)
    booking.payment_intent_id = None
    return True


def release_hold(booking):
    """Let go of a hold that was never charged"""
    intent = card_hold(booking)
    if intent is None or intent.status == 'canceled':
        return
    if intent.status == 'succeeded':
        raise PaymentProblem('This booking has already been charged. Refresh the page and try again.')
    stripe.PaymentIntent.cancel(intent.id)


def mark_charged(booking, intent):
    booking.status = 'confirmed'
    booking.paid_at = datetime.utcnow()
    record(booking, 'rental', booking.total_cost, intent.id)


def charge_hold(booking):
    """Charge the held amount. Called when the owner accepts."""
    intent = card_hold(booking)
    if intent and intent.status == 'requires_capture':
        intent = stripe.PaymentIntent.capture(intent.id, idempotency_key=f'capture-{intent.id}')
    if not intent or intent.status != 'succeeded':
        raise PaymentProblem("The hold on the renter's card has ended. Ask them to send a new request.")
    mark_charged(booking, intent)


# ---------- Refunds ----------

def refund_due(booking):
    """What a renter gets back if they cancel a paid booking today"""
    days_before = (booking.start_date - today()).days
    if days_before >= 2:
        return booking.total_cost
    if days_before == 1:
        return round(booking.total_cost / 2, 2)
    return 0


def refund(booking, amount):
    if amount <= 0:
        return
    if booking.owner_paid_at:
        raise PaymentProblem('The owner has already been paid for this booking.')
    if to_cents(amount) > to_cents(kept_amount(booking)):
        raise PaymentProblem(f'The refund can be at most ${kept_amount(booking):.2f}.')
    result = stripe.Refund.create(
        payment_intent=booking.payment_intent_id, amount=to_cents(amount),
        idempotency_key=f'refund-{booking.id}-{to_cents(booking.refund_amount or 0)}-{to_cents(amount)}')
    booking.refund_amount = round((booking.refund_amount or 0) + amount, 2)
    record(booking, 'refund', amount, result.id)


# ---------- Paying owners ----------

def payout_date(booking):
    """
    The day after the return, so a renter can report a problem during the whole rental.

    An early return counts only once both sides confirmed it, or an owner could mark one to be paid sooner.
    A late return doesn't hold the payout up: the owner earned it, and the late fee is charged apart from it.
    """
    if booking.status == 'cancelled':
        return booking.start_date + timedelta(days=1)
    last_day = booking.due_back
    if booking.owner_returned_on and booking.renter_returned_on:
        last_day = min(last_day, max(booking.owner_returned_on, booking.renter_returned_on))
    return last_day + timedelta(days=1)


def payout_is_due(booking):
    # Cancelled bookings count too: a late cancellation leaves part of the price for the owner
    return bool(booking.paid_at and not booking.owner_paid_at and booking.problem_status != 'open'
                and owner_payout(booking) > 0 and today() >= payout_date(booking))


def send_to_owner(booking, amount, intent, key):
    return stripe.Transfer.create(
        amount=to_cents(amount),
        currency='usd',
        destination=booking.equipment.owner.stripe_account_id,
        # Pays from this charge, even before the money reaches the site's available balance
        source_transaction=intent.latest_charge,
        description=f'Rental #{booking.id}: {booking.equipment.name}',
        metadata={'booking_id': booking.id},
        idempotency_key=key)


def pay_owner(booking):
    amount = owner_payout(booking)
    transfer = send_to_owner(booking, amount, card_hold(booking), f'owner-payout-{booking.id}-{booking.payment_intent_id}')
    booking.owner_paid_at = datetime.utcnow()
    record(booking, 'owner_payout', amount, transfer.id)


# ---------- Damage and late returns ----------

def charge_later(booking, kind):
    """
    Charge an approved amount to the renter's saved card and send it to the owner.
    
    `kind` is 'damage', which goes to the owner in full, or 'late', which the service fee applies to.
    It names the booking's columns: damage_amount, damage_status, damage_intent_id.
    """
    amount = getattr(booking, f'{kind}_amount')
    title = {'damage': 'Damage on', 'late': 'Late return of'}[kind]
    if not getattr(booking, f'{kind}_intent_id'):
        rental = card_hold(booking)
        intent = stripe.PaymentIntent.create(
            amount=to_cents(amount), currency='usd', payment_method_types=['card'],
            customer=booking.renter.stripe_customer_id, payment_method=rental.payment_method,
            description=f'{title} rental #{booking.id}: {booking.equipment.name}',
            metadata={'booking_id': booking.id, kind: 'true'},
            idempotency_key=f'{kind}-{booking.id}-{booking.payment_intent_id}')
        # Remember it before charging, so a second try picks up the same charge
        setattr(booking, f'{kind}_intent_id', intent.id)
        db.session.commit()
    intent = stripe.PaymentIntent.retrieve(getattr(booking, f'{kind}_intent_id'))
    if intent.status != 'succeeded':
        intent = stripe.PaymentIntent.confirm(intent.id, off_session=True)
    if intent.status != 'succeeded':
        raise PaymentProblem("The renter's bank did not approve the charge. Nothing was sent to the owner.")
    payout = late_payout(booking) if kind == 'late' else amount
    transfer = send_to_owner(booking, payout, intent, f'{kind}-payout-{booking.id}-{intent.id}')
    setattr(booking, f'{kind}_status', 'charged')
    record(booking, f'{kind}_charge', amount, intent.id)
    record(booking, f'{kind}_payout', payout, transfer.id)


def late_payout(booking):
    return payout_after_fee(booking.late_amount, booking.fee_percent or 0)


# ---------- What blocks deleting a person or listing ----------

def has_unfinished_money(booking):
    if booking.status in ('unpaid', 'pending', 'confirmed', 'active') or 'requested' in (booking.damage_status, booking.late_status):
        return True
    return bool(booking.paid_at and not booking.owner_paid_at and owner_payout(booking) > 0)
