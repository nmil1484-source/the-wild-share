import math

import stripe
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity
from datetime import datetime
from sqlalchemy import case, func, or_
from src.models.user import db, User
from src.models.equipment import Equipment
from src.models.booking import Booking
from src.models.report import REASONS, Report
from src import rental_payments as money
from src.closing import account_is_busy, close_account, close_listing, listing_is_busy
from src.utils.email_notifications import send_booking_email, send_notice

admin_mod_bp = Blueprint('admin_moderation', __name__)

def admin_required(fn):
    """Decorator to require admin privileges"""
    @jwt_required()
    def wrapper(*args, **kwargs):
        current_user_id = get_jwt_identity()
        user = User.query.get(current_user_id)
        
        if not user or not user.is_admin or user.is_banned:
            return jsonify({'error': 'Admin privileges required'}), 403
        
        return fn(*args, **kwargs)
    
    wrapper.__name__ = fn.__name__
    return wrapper


def one_page(query, key, describe):
    """20 rows at a time, for ?page="""
    page = query.paginate(page=request.args.get('page', 1, type=int), per_page=20, error_out=False)
    return jsonify({key: [describe(row) for row in page.items], 'total': page.total, 'pages': page.pages}), 200


def given_reason():
    reason = (request.get_json(silent=True) or {}).get('reason')
    return reason.strip()[:1000] if isinstance(reason, str) and reason.strip() else None


def user_row(user):
    return {**user.to_dict(), 'is_banned': bool(user.is_banned), 'ban_reason': user.ban_reason,
            'listing_count': sum(not item.deleted_at for item in user.equipment)}


def listing_row(equipment):
    return {**equipment.to_dict(), 'approval_status': equipment.approval_status, 'rejection_reason': equipment.rejection_reason,
            'owner_email': equipment.owner.email}


def booking_row(booking):
    return booking.to_dict(show_contact=True)


def report_row(report):
    return {
        'id': report.id,
        'reason': REASONS.get(report.reason, report.reason),
        'note': report.note,
        'created_at': report.created_at.isoformat() + 'Z',
        'reporter_email': report.reporter.email,
        'user': user_row(report.user),
        'equipment': listing_row(report.equipment) if report.equipment and not report.equipment.deleted_at else None,
        'times_reported': Report.query.filter_by(user_id=report.user_id).count()
    }


NEEDS_DECISION = or_(Booking.problem_status == 'open', Booking.damage_status == 'requested', Booking.late_status == 'requested')


# ==================== OVERVIEW ====================

@admin_mod_bp.route('/admin/dashboard/stats', methods=['GET'])
@admin_required
def get_dashboard_stats():
    """Counts and money for the admin overview"""
    kept = Booking.total_cost - func.coalesce(Booking.refund_amount, 0)
    share, least = kept * Booking.fee_percent / 100, func.coalesce(Booking.fee_minimum, 0)
    fee = case((share >= least, share), (kept < least, kept), else_=least)  # same as rental_payments.fee_for
    rented, fees = db.session.query(
        func.coalesce(func.sum(kept), 0), func.coalesce(func.sum(fee), 0)
    ).filter(Booking.paid_at.isnot(None)).one()
    people = User.query.filter(User.deleted_at.is_(None))
    listings = Equipment.query.filter(Equipment.deleted_at.is_(None))
    return jsonify({
        'total_users': people.count(),
        'banned_users': people.filter(User.is_banned.is_(True)).count(),
        'total_equipment': listings.count(),
        'unchecked_equipment': listings.filter(Equipment.approval_status == 'pending').count(),
        'paid_bookings': Booking.query.filter(Booking.paid_at.isnot(None)).count(),
        'rental_total': round(float(rented), 2),
        'fee_total': round(float(fees), 2),
        'open_reports': Report.query.filter_by(status='open').count(),
        'open_decisions': Booking.query.filter(NEEDS_DECISION).count()
    }), 200


# ==================== REPORTS ====================

@admin_mod_bp.route('/admin/reports', methods=['GET'])
@admin_required
def get_reports():
    """Open reports, oldest first"""
    return one_page(Report.query.filter_by(status='open').order_by(Report.id), 'reports', report_row)


@admin_mod_bp.route('/admin/reports/<int:report_id>/close', methods=['POST'])
@admin_required
def close_report(report_id):
    """Mark a report as handled. Hiding a listing or banning someone are separate steps."""
    report = db.session.get(Report, report_id)
    if not report:
        return jsonify({'error': 'Report not found'}), 404
    report.status = 'closed'
    report.closed_by = int(get_jwt_identity())
    report.closed_at = datetime.utcnow()
    db.session.commit()
    return jsonify({'success': True}), 200


# ==================== USERS ====================

def find_user(user_id):
    """(user, None), or (None, error response) for people an admin can't act on"""
    user = db.session.get(User, user_id)
    if not user or user.deleted_at:
        return None, (jsonify({'error': 'User not found'}), 404)
    if user.is_admin:
        return None, (jsonify({'error': 'Admin accounts cannot be changed here'}), 403)
    return user, None


@admin_mod_bp.route('/admin/users', methods=['GET'])
@admin_required
def get_all_users():
    query = User.query.filter(User.deleted_at.is_(None))
    for word in request.args.get('search', '').split():
        query = query.filter(or_(*(column.icontains(word, autoescape=True) for column in (User.email, User.first_name, User.last_name))))
    if request.args.get('status') == 'banned':
        query = query.filter(User.is_banned.is_(True))
    return one_page(query.order_by(User.created_at.desc(), User.id.desc()), 'users', user_row)


@admin_mod_bp.route('/admin/users/<int:user_id>/ban', methods=['POST'])
@admin_required
def ban_user(user_id):
    """End someone's access and hide their listings"""
    user, error = find_user(user_id)
    if error:
        return error
    user.is_banned = True
    user.ban_reason = given_reason()
    user.banned_at = datetime.utcnow()
    user.banned_by = int(get_jwt_identity())
    db.session.commit()
    return jsonify({'success': True}), 200


@admin_mod_bp.route('/admin/users/<int:user_id>/unban', methods=['POST'])
@admin_required
def unban_user(user_id):
    user, error = find_user(user_id)
    if error:
        return error
    user.is_banned = False
    user.ban_reason = user.banned_at = user.banned_by = None
    db.session.commit()
    return jsonify({'success': True}), 200


@admin_mod_bp.route('/admin/users/<int:user_id>', methods=['DELETE'])
@admin_required
def delete_user(user_id):
    """Remove someone's personal details and listings. Payment records stay."""
    user, error = find_user(user_id)
    if error:
        return error
    if account_is_busy(user):
        return jsonify({'error': 'This user has open bookings or payments. Finish those first.'}), 409
    close_account(user)
    db.session.commit()
    return jsonify({'success': True}), 200


# ==================== LISTINGS ====================

@admin_mod_bp.route('/admin/equipment', methods=['GET'])
@admin_required
def get_all_equipment():
    query = Equipment.query.filter(Equipment.deleted_at.is_(None))
    status = request.args.get('status')  # pending (not checked yet), approved, rejected (hidden)
    if status:
        query = query.filter(Equipment.approval_status == status)
    for word in request.args.get('search', '').split():
        query = query.filter(or_(Equipment.name.icontains(word, autoescape=True), Equipment.description.icontains(word, autoescape=True)))
    return one_page(query.order_by(Equipment.created_at.desc(), Equipment.id.desc()), 'equipment', listing_row)


def review_listing(equipment_id, status, reason=None):
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment or equipment.deleted_at:
        return None
    equipment.approval_status = status
    equipment.approved_by = int(get_jwt_identity())
    equipment.approved_at = datetime.utcnow()
    equipment.rejection_reason = reason
    db.session.commit()
    return equipment


@admin_mod_bp.route('/admin/equipment/<int:equipment_id>/approve', methods=['POST'])
@admin_required
def approve_equipment(equipment_id):
    """Mark a listing as checked, or show a hidden one again"""
    if not review_listing(equipment_id, 'approved'):
        return jsonify({'error': 'Equipment not found'}), 404
    return jsonify({'success': True}), 200


@admin_mod_bp.route('/admin/equipment/<int:equipment_id>/reject', methods=['POST'])
@admin_required
def reject_equipment(equipment_id):
    """Hide a listing and tell the owner why"""
    reason = given_reason()
    if not reason:
        return jsonify({'error': 'Give a reason. The owner will see it.'}), 400
    equipment = review_listing(equipment_id, 'rejected', reason)
    if not equipment:
        return jsonify({'error': 'Equipment not found'}), 404
    send_notice(equipment.owner.email, f'Your listing is hidden: {equipment.name}',
                f'We hid "{equipment.name}" from other people. Reason: {reason} Fix it, then reply to our support address.')
    return jsonify({'success': True}), 200


@admin_mod_bp.route('/admin/equipment/<int:equipment_id>', methods=['DELETE'])
@admin_required
def delete_equipment(equipment_id):
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment or equipment.deleted_at:
        return jsonify({'error': 'Equipment not found'}), 404
    if listing_is_busy(equipment):
        return jsonify({'error': 'This listing has open bookings or payments. Finish those first.'}), 409
    close_listing(equipment)
    db.session.commit()
    return jsonify({'success': True}), 200


# ==================== BOOKINGS ====================

@admin_mod_bp.route('/admin/bookings', methods=['GET'])
@admin_required
def get_all_bookings():
    """All bookings, newest first, or only those waiting for a decision (?status=decision)"""
    query = Booking.query
    if request.args.get('status') == 'decision':
        query = query.filter(NEEDS_DECISION)
    return one_page(query.order_by(Booking.id.desc()), 'bookings', booking_row)


# ==================== RENTAL MONEY ====================

@admin_mod_bp.route('/admin/bookings/<int:booking_id>/problem', methods=['POST'])
@admin_required
def resolve_problem(booking_id):
    """Close a renter's report: refund some, all or none. The owner is paid from what is left."""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or booking.problem_status != 'open':
        return jsonify({'error': 'There is no open problem on this booking'}), 400
    try:
        amount = round(float(request.get_json().get('refund_amount')), 2)
    except (TypeError, ValueError):
        amount = math.nan
    if not math.isfinite(amount) or amount < 0:
        return jsonify({'error': 'Enter the refund, or 0 for none'}), 400
    try:
        money.refund(booking, amount)
    except (money.PaymentProblem, stripe.StripeError) as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 409
    booking.problem_status = 'resolved'
    db.session.commit()
    send_booking_email(booking, 'problem_resolved')
    send_booking_email(booking, 'problem_resolved_owner')
    return jsonify({'success': True, 'booking': booking.to_dict(show_contact=True)}), 200


@admin_mod_bp.route('/admin/bookings/<int:booking_id>/damage', methods=['POST'])
@admin_required
def resolve_damage(booking_id):
    return decide_charge(booking_id, 'damage')


@admin_mod_bp.route('/admin/bookings/<int:booking_id>/late', methods=['POST'])
@admin_required
def resolve_late(booking_id):
    return decide_charge(booking_id, 'late')


def decide_charge(booking_id, kind):
    """Approve a damage or late report, which charges the renter's saved card and pays the owner, or reject it"""
    booking = db.session.get(Booking, booking_id, with_for_update=True)
    if not booking or getattr(booking, f'{kind}_status') != 'requested':
        return jsonify({'error': f'There is no open {kind} report on this booking'}), 400
    approve = request.get_json().get('approve')
    if approve not in (True, False):
        return jsonify({'error': 'Choose approve or reject'}), 400
    if approve and not booking.can_be_charged(kind):
        return jsonify({'error': f'The renter has {booking.ANSWER_DAYS} days to answer. Decide once they have, or when the time is up.'}), 400
    if approve:
        try:
            money.charge_later(booking, kind)
        except (money.PaymentProblem, stripe.StripeError) as e:
            db.session.rollback()
            return jsonify({'error': f'{e} You can try again; nobody is charged twice.'}), 409
    elif getattr(booking, f'{kind}_intent_id'):
        return jsonify({'error': 'A charge was already started. Approve again to finish it, or refund it in Stripe.'}), 409
    else:
        setattr(booking, f'{kind}_status', 'rejected')
    db.session.commit()
    send_booking_email(booking, f'{kind}_charged' if approve else f'{kind}_rejected')
    send_booking_email(booking, f'{kind}_charged_owner' if approve else f'{kind}_rejected_owner')
    return jsonify({'success': True, 'booking': booking.to_dict(show_contact=True)}), 200
