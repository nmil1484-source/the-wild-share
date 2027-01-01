"""
The money side of a rental. Stripe does the work; this decides how much and when.

    request   the renter's card is held for the rental price, not charged
    accept    the held amount is charged, and the site keeps it
    day after pickup    the owner is paid, minus the service fee
    cancel    before acceptance the hold is released; afterwards refund_due() applies
    damage    the deposit is never taken up front; an admin approves any charge to the saved card

Callers lock the booking row first. Every call that moves money has an idempotency key, so
repeating a step that was cut off never moves the money twice.
"""
import os
from datetime import datetime, timedelta

import stripe

from src.models.user import db
from src.models.payment import Payment
from src.site_time import today

stripe.api_key = os.environ.get('STRIPE_SECRET_KEY', 'sk_test_placeholder')

# Banks release a card hold after about 7 days, so stop before that
HOLD_DAYS = 6
UNPAID_DAYS = 1
DAMAGE_REPORT_DAYS = 14


def read_fee_percent():
    """The site's share of each rental, taken from the owner's payout. RENTAL_FEE_PERCENT changes it."""
    percent = float(os.environ.get('RENTAL_FEE_PERCENT') or 8)
    if not 0 <= percent < 100:
        raise RuntimeError('RENTAL_FEE_PERCENT must be at least 0 and less than 100')
    return percent


RENTAL_FEE_PERCENT = read_fee_percent()


class PaymentProblem(Exception):
    """A payment step that can't go ahead, with a message for the person"""


def to_cents(amount):
    """Stripe amounts are whole cents. Rounding matters: int(19.99 * 100) is 1998."""
    return int(round(amount * 100))


def payout_after_fee(amount, percent):
    return round(amount - round(amount * percent / 100, 2), 2)


def kept_amount(booking):
    """What is left of the rental price after refunds"""
    return round(booking.total_cost - (booking.refund_amount or 0), 2)


def owner_payout(booking):
    """What the owner gets, at the fee in force when the booking was made"""
    percent = RENTAL_FEE_PERCENT if booking.fee_percent is None else booking.fee_percent
    return payout_after_fee(kept_amount(booking), percent)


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
    options = {}
    if booking.deposit_amount > 0:
        # Save the card, so approved damage can be charged up to the deposit
        options['setup_future_usage'] = 'off_session'
    intent = stripe.PaymentIntent.create(
        amount=to_cents(booking.total_cost),
        currency='usd',
        capture_method='manual',
        payment_method_types=['card'],
        customer=customer_id(booking.renter),
        description=f'Rental #{booking.id}: {booking.equipment.name}',
        metadata={'booking_id': booking.id},
        **options)
    booking.payment_intent_id = intent.id
    return intent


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
    return booking.start_date + timedelta(days=1)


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


# ---------- Damage ----------

def charge_damage(booking):
    """Charge approved damage to the renter's saved card and send it to the owner"""
    if not booking.damage_intent_id:
        rental = card_hold(booking)
        intent = stripe.PaymentIntent.create(
            amount=to_cents(booking.damage_amount), currency='usd', payment_method_types=['card'],
            customer=booking.renter.stripe_customer_id, payment_method=rental.payment_method,
            description=f'Damage on rental #{booking.id}: {booking.equipment.name}',
            metadata={'booking_id': booking.id, 'damage': 'true'},
            idempotency_key=f'damage-{booking.id}-{booking.payment_intent_id}')
        # Remember it before charging, so a second try picks up the same charge
        booking.damage_intent_id = intent.id
        db.session.commit()
    intent = stripe.PaymentIntent.retrieve(booking.damage_intent_id)
    if intent.status != 'succeeded':
        intent = stripe.PaymentIntent.confirm(intent.id, off_session=True)
    if intent.status != 'succeeded':
        raise PaymentProblem("The renter's bank did not approve the charge. Nothing was sent to the owner.")
    transfer = send_to_owner(booking, booking.damage_amount, intent, f'damage-payout-{booking.id}-{intent.id}')
    booking.damage_status = 'charged'
    record(booking, 'damage_charge', booking.damage_amount, intent.id)
    record(booking, 'damage_payout', booking.damage_amount, transfer.id)


# ---------- What blocks deleting a person or listing ----------

def has_unfinished_money(booking):
    if booking.status in ('unpaid', 'pending', 'confirmed', 'active') or booking.damage_status == 'requested':
        return True
    return bool(booking.paid_at and not booking.owner_paid_at and owner_payout(booking) > 0)
