"""
Booking requests.

    unpaid -> pending (card held) -> confirmed (accepted, card charged) -> active (picked up) -> completed (returned)
    unpaid or pending -> declined, cancelled or expired (hold released)
    confirmed -> cancelled (refunded by the cancellation rules)

rental_payments.py decides how the money moves. run_daily_jobs.py expires requests and pays owners.
"""
import math
import os
from datetime import datetime, timedelta

import stripe
from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import and_

from src.models.user import db, User
from src.models.equipment import BlockedDay, Equipment
from src.models.booking import Booking
from src.models.condition_photo import ConditionPhoto
from src import agreements, photos
from src import rental_payments as money
from src.pricing import MAX_RENTAL_DAYS, rental_price
from src.routes.boost import boosts_on
from src.routes.verification import IDENTITY_CHECK_ABOVE, can_rent_equipment, needs_identity_check, record_completed_rental
from src.site_time import today
from src.utils.email_notifications import send_booking_email, send_signed_agreements

bookings_bp = Blueprint('bookings', __name__)

BOOKED_STATUSES = ('confirmed', 'active')

# new status -> (who may set it, from which statuses)
TRANSITIONS = {
    'confirmed': ('owner', ('pending',)),
    'declined': ('owner', ('pending',)),
    'active': ('owner', ('confirmed',)),
    'completed': ('owner', ('active',)),
    'cancelled': ('either', ('unpaid', 'pending', 'confirmed')),
}


def parse_dates(values, allow_same_day=False):
    """Return (start, end, None) or (None, None, error message)"""
    try:
        start = datetime.strptime(values['start_date'], '%Y-%m-%d').date()
        end = datetime.strptime(values['end_date'], '%Y-%m-%d').date()
    except (KeyError, TypeError, ValueError):
        return None, None, 'Choose a start date and an end date'
    if start > end or (start == end and not allow_same_day):
        return None, None, 'End date must be after start date'
    if start < today():
        return None, None, 'Start date cannot be in the past'
    if (end - start).days > MAX_RENTAL_DAYS:
        return None, None, f'Rentals can be at most {MAX_RENTAL_DAYS} days'
    return start, end, None


def overlapping(equipment_id, start, end, *conditions):
    return Booking.query.filter(
        Booking.equipment_id == equipment_id,
        Booking.start_date <= end,
        Booking.due_back >= start,
        *conditions
    ).first()


def is_booked(equipment_id, start, end):
    """Only accepted bookings hold dates. Several people can ask for the same ones."""
    return overlapping(equipment_id, start, end, Booking.status.in_(BOOKED_STATUSES)) is not None


def is_open(equipment_id, start, end):
    """Whether people can ask for these dates: not booked, and not blocked by the owner"""
    blocked = BlockedDay.query.filter(BlockedDay.equipment_id == equipment_id, BlockedDay.day.between(start, end))
    return not is_booked(equipment_id, start, end) and blocked.first() is None


def open_for(start, end):
    """is_open() and can_take_bookings() as conditions for a search"""
    return (
        ~Equipment.bookings.any(and_(
            Booking.status.in_(BOOKED_STATUSES), Booking.start_date <= end, Booking.due_back >= start)),
        ~Equipment.blocked_days.any(BlockedDay.day.between(start, end)),
        Equipment.owner.has(and_(User.stripe_account_id.isnot(None), User.stripe_onboarding_complete.is_(True)))
    )


def can_take_bookings(equipment):
    owner = equipment.owner
    return bool(equipment.is_available and equipment.is_public and owner.stripe_account_id and owner.stripe_onboarding_complete)


def payment_error(error):
    """Undo unsaved changes and explain what went wrong"""
    db.session.rollback()
    if isinstance(error, money.PaymentProblem):
        return jsonify({'error': str(error)}), 409
    if isinstance(error, stripe.CardError):
        return jsonify({'error': error.user_message or 'The card was declined.'}), 402
    print(f'Stripe error: {error}')
    return jsonify({'error': 'We could not reach our payment provider. Please try again. You will not be charged twice.'}), 502


PAYMENT_ERRORS = (money.PaymentProblem, stripe.StripeError)


@bookings_bp.route('/rental-fee', methods=['GET'])
def get_rental_fee():
    """The current service fee, so every page shows the same number, and whether boosts are for sale"""
    return jsonify({'fee_percent': money.RENTAL_FEE_PERCENT, 'fee_minimum': money.RENTAL_FEE_MINIMUM, 'boosts_on': boosts_on()}), 200


@bookings_bp.route('/equipment/<int:equipment_id>/estimate', methods=['GET'])
def get_estimate(equipment_id):
    """What a rental would cost, shown before the request is sent"""
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment:
        return jsonify({'error': 'Equipment not found'}), 404
    
    start, end, error = parse_dates(request.args)
    if error:
        return jsonify({'error': error}), 400
    
    days = (end - start).days
    total = rental_price(equipment, days)
    return jsonify({
        'total_days': days,
        'total_cost': total,
        'deposit_amount': equipment.security_deposit or 0,
        'late_daily_fee': money.late_daily_fee(equipment.daily_price),
        'fee_percent': money.RENTAL_FEE_PERCENT,
        'owner_payout': money.payout_after_fee(total, money.RENTAL_FEE_PERCENT, money.RENTAL_FEE_MINIMUM),
        'available': is_open(equipment_id, start, end)
    }), 200


@bookings_bp.route('/bookings', methods=['POST'])
@jwt_required()
def create_booking():
    """Start a booking request. The owner hears about it once the renter's card is held."""
    user_id = int(get_jwt_identity())
    data = request.get_json()
    
    if not data.get('equipment_id'):
        return jsonify({'error': 'equipment_id is required'}), 400
    
    equipment = db.session.get(Equipment, data['equipment_id'])
    if not equipment:
        return jsonify({'error': 'Equipment not found'}), 404
    
    if not equipment.is_available or not equipment.is_public:
        return jsonify({'error': 'Equipment is not available'}), 400
    
    if equipment.owner_id == user_id:
        return jsonify({'error': 'You cannot book your own equipment'}), 400
    
    if not can_take_bookings(equipment):
        return jsonify({'error': 'This owner has not finished setting up payments yet, so this item cannot be booked.'}), 400
    
    renter = db.session.get(User, user_id)
    can_rent, trust_message = can_rent_equipment(renter, equipment.daily_price)
    if not can_rent:
        return jsonify({'error': trust_message, 'trust_level': renter.trust_level}), 403
    
    if needs_identity_check(renter, equipment):
        return jsonify({'error': f'This item has a damage limit over ${IDENTITY_CHECK_ABOVE}, so we need to check your identity first. '
                                 'Open your profile and press "Verify My Identity". It takes a few minutes.'}), 403
    
    start, end, error = parse_dates(data)
    if error:
        return jsonify({'error': error}), 400
    
    if not is_open(equipment.id, start, end):
        return jsonify({'error': 'This item is not available for some of these dates'}), 400
    
    if overlapping(equipment.id, start, end, Booking.renter_id == user_id, Booking.status == 'pending'):
        return jsonify({'error': 'You already asked for these dates. The owner has not answered yet.'}), 400
    
    # Starting over replaces a checkout the renter left unfinished
    unfinished = overlapping(equipment.id, start, end, Booking.renter_id == user_id, Booking.status == 'unpaid')
    if unfinished:
        try:
            money.release_hold(unfinished)
        except PAYMENT_ERRORS as e:
            return payment_error(e)
        unfinished.status = 'cancelled'
    
    days = (end - start).days
    booking = Booking(
        equipment_id=equipment.id,
        renter_id=user_id,
        start_date=start,
        end_date=end,
        total_days=days,
        daily_rate=equipment.daily_price,
        total_cost=rental_price(equipment, days),
        deposit_amount=equipment.security_deposit or 0,
        late_daily_fee=money.late_daily_fee(equipment.daily_price),
        fee_percent=money.RENTAL_FEE_PERCENT,
        fee_minimum=money.RENTAL_FEE_MINIMUM,
        status='unpaid'
    )
    db.session.add(booking)
    db.session.commit()
    
    return jsonify({
        'message': 'Add a card to send your request',
        'booking': booking.to_dict()
    }), 201


def send_request_if_held(booking, intent):
    """Pass the request to the owner once Stripe says the card is held. The caller commits and emails."""
    if booking.status != 'unpaid' or intent is None or intent.status != 'requires_capture':
        return False
    if agreements.missing(booking, booking.renter_id):
        return False
    if booking.start_date < today() or not is_open(booking.equipment_id, booking.start_date, booking.end_date):
        money.release_hold(booking)
        booking.status = 'cancelled'
        return False
    booking.status = 'pending'
    booking.held_at = datetime.utcnow()
    return True


@bookings_bp.route('/bookings/<int:booking_id>/payment', methods=['POST'])
@jwt_required()
def booking_payment(booking_id):
    """
    Start, resume or finish holding the renter's card.
    
    The page calls this before showing the card form and again after the bank answers. Stripe
    decides whether the card is held, so a closed browser or a repeated call does no harm.
    """
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.renter_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    
    if booking.status == 'unpaid' and agreements.missing(booking, booking.renter_id):
        return jsonify({'error': 'Please accept the rental agreements first.'}), 400
    
    try:
        intent = money.start_hold(booking) if booking.status == 'unpaid' else None
        if money.refuse_prepaid_card(booking, intent):
            db.session.commit()
            return jsonify({'error': 'We can\'t take prepaid cards, and your card was not charged. Open My Bookings and press "Add Card" to use a debit or credit card.'}), 402
        sent = send_request_if_held(booking, intent)
    except PAYMENT_ERRORS as e:
        return payment_error(e)
    db.session.commit()
    
    if sent:
        send_booking_email(booking, 'requested')
        send_booking_email(booking, 'request_receipt')
    if booking.status in ('cancelled', 'expired', 'declined'):
        return jsonify({'error': 'These dates are no longer available. Your card was not charged.'}), 409
    
    response = {'booking': booking.to_dict()}
    if booking.status == 'unpaid':
        # The key comes from here so the browser always uses the same Stripe account as the server
        response.update(client_secret=intent.client_secret, publishable_key=os.environ.get('STRIPE_PUBLISHABLE_KEY'))
    return jsonify(response), 200


@bookings_bp.route('/bookings/<int:booking_id>', methods=['GET'])
@jwt_required()
def get_booking(booking_id):
    """Get a specific booking"""
    user_id = int(get_jwt_identity())
    booking = db.session.get(Booking, booking_id)
    
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
    
    if user_id not in (booking.renter_id, booking.equipment.owner_id):
        return jsonify({'error': 'Unauthorized'}), 403
    
    return jsonify(booking.to_dict()), 200


@bookings_bp.route('/my-bookings', methods=['GET'])
@jwt_required()
def get_my_bookings():
    """Bookings the current user made as a renter"""
    bookings = Booking.query.filter_by(
        renter_id=int(get_jwt_identity())
    ).order_by(Booking.created_at.desc()).all()
    return jsonify([booking.to_dict() for booking in bookings]), 200


@bookings_bp.route('/owner-bookings', methods=['GET'])
@jwt_required()
def get_owner_bookings():
    """Requests and bookings for the current user's equipment"""
    bookings = Booking.query.join(Equipment).filter(
        Equipment.owner_id == int(get_jwt_identity())
    ).order_by(Booking.created_at.desc()).all()
    return jsonify([booking.to_dict() for booking in bookings]), 200


def accept_booking(booking):
    """Charge the renter's card and confirm, unless another request was accepted for the same dates"""
    # Lock the listing so two overlapping requests can't be accepted at the same moment
    db.session.get(Equipment, booking.equipment_id, with_for_update=True, populate_existing=True)
    if booking.start_date < today():
        raise money.PaymentProblem('The pickup date has passed, so this request can no longer be accepted.')
    if agreements.missing(booking, booking.equipment.owner_id):
        raise money.PaymentProblem('Please accept the rental agreement first.')
    if is_booked(booking.equipment_id, booking.start_date, booking.end_date):
        raise money.PaymentProblem('You already accepted another booking for these dates')
    money.charge_hold(booking)


def cancel_booking(booking, by_owner):
    if booking.status != 'confirmed':
        money.release_hold(booking)
    elif by_owner:
        # Also refused by refund() once the owner has been paid
        money.refund(booking, money.kept_amount(booking))
    else:
        if booking.start_date < today():
            raise money.PaymentProblem('This rental has started, so it cannot be cancelled. Report a problem instead.')
        money.refund(booking, money.refund_due(booking))
    booking.status = 'cancelled'


@bookings_bp.route('/bookings/<int:booking_id>/status', methods=['PUT'])
@jwt_required()
def update_booking_status(booking_id):
    """Accept, decline, cancel, or record a pickup or return"""
    user_id = int(get_jwt_identity())
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
    
    is_owner = booking.equipment.owner_id == user_id
    if not is_owner and booking.renter_id != user_id:
        return jsonify({'error': 'Unauthorized'}), 403
    
    old_status = booking.status
    new_status = request.get_json().get('status')
    who, allowed_from = TRANSITIONS.get(new_status, (None, ()))
    if old_status not in allowed_from or (who == 'owner' and not is_owner):
        return jsonify({'error': 'This booking cannot be changed that way'}), 400
    
    if new_status == 'active' and not booking.has_owner_photos('pickup'):
        return jsonify({'error': 'Add photos of the gear first. They protect you if it comes back damaged.'}), 400
    
    try:
        if new_status == 'confirmed':
            accept_booking(booking)
        elif new_status == 'cancelled':
            cancel_booking(booking, is_owner)
        elif new_status == 'declined':
            money.release_hold(booking)
            booking.status = 'declined'
        else:
            booking.status = new_status
            if new_status == 'completed':
                booking.owner_returned_on = today()
                record_completed_rental(booking.renter)
    except PAYMENT_ERRORS as e:
        return payment_error(e)
    
    db.session.commit()
    
    if new_status == 'cancelled' and old_status != 'unpaid':
        send_booking_email(booking, 'cancelled_by_owner' if is_owner else 'cancelled_by_renter')
        if not is_owner:
            send_booking_email(booking, 'cancelled_receipt' if booking.paid_at else 'request_cancelled')
    elif new_status in ('confirmed', 'declined'):
        send_booking_email(booking, new_status)
    elif new_status == 'completed' and not booking.renter_returned_on:
        send_booking_email(booking, 'returned_renter')
    if new_status == 'confirmed':
        send_signed_agreements(booking)
    
    return jsonify({
        'message': 'Booking updated',
        'booking': booking.to_dict()
    }), 200


@bookings_bp.route('/bookings/<int:booking_id>/returned', methods=['POST'])
@jwt_required()
def confirm_return(booking_id):
    """The renter's word that the gear is back. The owner confirms by marking it as returned."""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.renter_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    if not booking.can_confirm_return:
        return jsonify({'error': 'This return cannot be confirmed'}), 400
    booking.renter_returned_on = today()
    db.session.commit()
    if booking.status == 'active':
        send_booking_email(booking, 'returned_owner')
    return jsonify({'message': 'Return confirmed', 'booking': booking.to_dict()}), 200


@bookings_bp.route('/bookings/<int:booking_id>/problem', methods=['POST'])
@jwt_required()
def report_problem(booking_id):
    """A renter's report holds the owner's payout until an admin decides"""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.renter_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    
    note = str(request.get_json().get('note') or '').strip()
    if not note:
        return jsonify({'error': 'Tell us what went wrong'}), 400
    if booking.status not in ('confirmed', 'active', 'completed') or booking.start_date > today():
        return jsonify({'error': 'You can report a problem from the pickup day on'}), 400
    if booking.owner_paid_at:
        return jsonify({'error': 'The owner has already been paid. Email us and we will help you sort it out.'}), 400
    if booking.problem_status:
        return jsonify({'error': 'You already reported a problem with this rental'}), 400
    
    booking.problem_note, booking.problem_status = note[:2000], 'open'
    db.session.commit()
    send_booking_email(booking, 'problem_reported')
    send_booking_email(booking, 'problem_reported_admin')
    return jsonify({'message': 'Problem reported', 'booking': booking.to_dict()}), 200


@bookings_bp.route('/bookings/<int:booking_id>/damage', methods=['POST'])
@jwt_required()
def report_damage(booking_id):
    """An owner asks for up to the damage limit. Nothing is charged until an admin approves."""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.equipment.owner_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    
    data = request.get_json()
    note = str(data.get('note') or '').strip()
    try:
        amount = round(float(data.get('amount')), 2)
    except (TypeError, ValueError):
        amount = math.nan
    if not note:
        return jsonify({'error': 'Describe the damage'}), 400
    if booking.status not in ('active', 'completed'):
        return jsonify({'error': 'You can report damage once the renter has picked up the equipment'}), 400
    if today() > booking.due_back + timedelta(days=money.DAMAGE_REPORT_DAYS):
        return jsonify({'error': f'Damage must be reported within {money.DAMAGE_REPORT_DAYS} days of the return date'}), 400
    if not booking.has_owner_photos('return') and not booking.is_missing:
        return jsonify({'error': 'Add photos that show the damage first'}), 400
    if booking.damage_status:
        return jsonify({'error': 'You already reported damage on this rental'}), 400
    if not (math.isfinite(amount) and 1 <= amount <= booking.deposit_amount):
        return jsonify({'error': f'Enter an amount from $1 up to the ${booking.deposit_amount:.2f} damage limit'}), 400
    
    booking.damage_amount, booking.damage_note, booking.damage_status = amount, note[:2000], 'requested'
    booking.damage_reported_at = datetime.utcnow()
    db.session.commit()
    send_booking_email(booking, 'damage_reported')
    send_booking_email(booking, 'damage_reported_admin')
    return jsonify({'message': 'Damage reported', 'booking': booking.to_dict()}), 200


def photo_problem(booking, user_id, stage):
    """Why this person can't add photos for this stage now, or None"""
    is_owner = user_id != booking.renter_id
    if stage == 'pickup':
        # The owner's must be from before the gear left. The renter may notice something a bit later.
        if booking.status not in (('confirmed',) if is_owner else ('confirmed', 'active')):
            return 'Pickup photos can no longer be added to this rental'
        if today() < booking.start_date - timedelta(days=1):
            return 'You can add pickup photos from the day before pickup'
    elif stage == 'return':
        if booking.status not in ('active', 'completed'):
            return 'You can add return photos once the gear has been picked up'
        answering = not is_owner and 'requested' in (booking.damage_status, booking.late_status)
        if today() > booking.due_back + timedelta(days=money.DAMAGE_REPORT_DAYS) and not answering:
            return 'Return photos can no longer be added to this rental'
    else:
        return 'Choose pickup or return'
    return None


@bookings_bp.route('/bookings/<int:booking_id>/photos', methods=['POST'])
@jwt_required()
def add_condition_photos(booking_id):
    """Photos of the gear, as files called "files" with a `stage` of pickup or return. They can't be taken back."""
    user_id = int(get_jwt_identity())
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or user_id not in (booking.renter_id, booking.equipment.owner_id):
        return jsonify({'error': 'Booking not found'}), 404
    
    stage, files = request.form.get('stage'), request.files.getlist('files')
    problem = photo_problem(booking, user_id, stage)
    if problem:
        return jsonify({'error': problem}), 400
    if not files:
        return jsonify({'error': 'Choose at least one photo'}), 400
    have = sum(photo.stage == stage and photo.user_id == user_id for photo in booking.condition_photos)
    if have + len(files) > ConditionPhoto.PER_PERSON:
        return jsonify({'error': f'You can add up to {ConditionPhoto.PER_PERSON} photos each time. You have {have} already.'}), 400
    try:
        ConditionPhoto.add(booking, user_id, stage, [file.read() for file in files])
    except photos.BadPhoto as e:
        return jsonify({'error': str(e)}), 400
    except (BotoCoreError, ClientError) as e:
        db.session.rollback()
        print(f'Photo storage failed: {e}')
        return jsonify({'error': 'We could not save your photos. Please try again.'}), 502
    db.session.commit()
    return jsonify({'message': 'Photos added', 'booking': booking.to_dict()}), 201


@bookings_bp.route('/bookings/<int:booking_id>/answer', methods=['POST'])
@jwt_required()
def answer_report(booking_id):
    """A renter gives their side of a `kind` report, damage or late, once"""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.renter_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    data = request.get_json()
    kind, note = data.get('kind'), str(data.get('note') or '').strip()
    if kind not in ('damage', 'late') or getattr(booking, f'{kind}_status') != 'requested' or getattr(booking, f'{kind}_answer'):
        return jsonify({'error': 'There is no report waiting for your answer'}), 400
    if not note:
        return jsonify({'error': 'Tell us your side'}), 400
    setattr(booking, f'{kind}_answer', note[:2000])
    db.session.commit()
    send_booking_email(booking, f'{kind}_answered_admin')
    return jsonify({'message': 'Answer sent', 'booking': booking.to_dict()}), 200


@bookings_bp.route('/bookings/<int:booking_id>/extend', methods=['POST'])
@jwt_required()
def extend_booking(booking_id):
    """An owner gives the renter until a later day, for free. Late fees count from that day."""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.equipment.owner_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    if booking.status not in BOOKED_STATUSES or booking.late_status:
        return jsonify({'error': 'The return date of this rental can no longer be changed'}), 400
    try:
        day = datetime.strptime(request.get_json()['return_date'], '%Y-%m-%d').date()
    except (KeyError, TypeError, ValueError):
        return jsonify({'error': 'Choose the new return date'}), 400
    if day <= booking.due_back or day < today():
        return jsonify({'error': 'Choose a day after the current return date, today or later'}), 400
    if (day - booking.start_date).days > MAX_RENTAL_DAYS:
        return jsonify({'error': f'Rentals can be at most {MAX_RENTAL_DAYS} days'}), 400
    
    db.session.get(Equipment, booking.equipment_id, with_for_update=True)
    if overlapping(booking.equipment_id, booking.start_date, day, Booking.status.in_(BOOKED_STATUSES), Booking.id != booking.id):
        return jsonify({'error': 'Another booking you accepted needs the gear by then'}), 400
    
    booking.extended_to = day
    booking.return_reminded_at = booking.overdue_reminded_at = None
    db.session.commit()
    send_booking_email(booking, 'extended')
    return jsonify({'message': 'Return date changed', 'booking': booking.to_dict()}), 200


@bookings_bp.route('/bookings/<int:booking_id>/late', methods=['POST'])
@jwt_required()
def report_late(booking_id):
    """An owner asks for the late fee: `returned_on`, or nothing if it is still not back after LATE_DAYS_MAX days"""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.equipment.owner_id != int(get_jwt_identity()):
        return jsonify({'error': 'Booking not found'}), 404
    
    data = request.get_json()
    if booking.status not in ('active', 'completed') or not booking.late_daily_fee:
        return jsonify({'error': 'A late fee does not apply to this rental'}), 400
    if booking.late_status:
        return jsonify({'error': 'You already reported this rental as late'}), 400
    if today() > booking.due_back + timedelta(days=money.DAMAGE_REPORT_DAYS):
        return jsonify({'error': f'A late return must be reported within {money.DAMAGE_REPORT_DAYS} days of the return date'}), 400
    
    if data.get('returned_on'):
        try:
            returned = datetime.strptime(data['returned_on'], '%Y-%m-%d').date()
        except (TypeError, ValueError):
            return jsonify({'error': 'Choose the day it came back'}), 400
        if not booking.due_back < returned <= today():
            return jsonify({'error': 'Choose a day after the return date, up to today'}), 400
        days = (returned - booking.due_back).days
        what = f'It came back on {returned:%b} {returned.day}, {returned.year}.'
    else:
        days = (today() - booking.due_back).days
        if days < money.LATE_DAYS_MAX:
            return jsonify({'error': f'If it is still not back, you can report that {money.LATE_DAYS_MAX} days after the return date. Until then, message the renter.'}), 400
        what = 'It has not come back.'
    
    booking.late_days = min(days, money.LATE_DAYS_MAX)
    booking.late_amount = round(booking.late_days * booking.late_daily_fee, 2)
    booking.late_note = f"{what} {str(data.get('note') or '').strip()[:2000]}".strip()
    booking.late_status = 'requested'
    booking.late_reported_at = datetime.utcnow()
    db.session.commit()
    send_booking_email(booking, 'late_reported')
    send_booking_email(booking, 'late_reported_admin')
    return jsonify({'message': 'Late return reported', 'booking': booking.to_dict()}), 200
