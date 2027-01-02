from datetime import timedelta

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity

from src.models.booking import Booking
from src.models.equipment import BlockedDay, Equipment
from src.models.user import db
from src.routes.bookings import BOOKED_STATUSES, parse_dates
from src.site_time import today

availability_bp = Blueprint('availability', __name__)


@availability_bp.route('/equipment/<int:equipment_id>/blocked-dates', methods=['GET'])
@jwt_required(optional=True)
def get_blocked_dates(equipment_id):
    """Days that can't be booked, from today on. Only the owner learns which ones they blocked themselves."""
    equipment = db.session.get(Equipment, equipment_id)
    is_owner = equipment and get_jwt_identity() == str(equipment.owner_id)
    if not equipment or not (equipment.is_public or is_owner):
        return jsonify({'error': 'Equipment not found'}), 404
    
    booked = set()
    for booking in Booking.query.filter(
        Booking.equipment_id == equipment_id,
        Booking.status.in_(BOOKED_STATUSES),
        Booking.due_back >= today()
    ):
        days = (booking.due_back - booking.start_date).days + 1
        booked.update(booking.start_date + timedelta(days=n) for n in range(days))
    blocked = {row.day for row in BlockedDay.query.filter(BlockedDay.equipment_id == equipment_id, BlockedDay.day >= today())}
    
    response = {'blocked_dates': sorted(day.isoformat() for day in booked | blocked if day >= today())}
    if is_owner:
        response['blocked_by_owner'] = sorted(day.isoformat() for day in blocked)
    return jsonify(response), 200


@availability_bp.route('/equipment/<int:equipment_id>/blocked-dates', methods=['PUT'])
@jwt_required()
def set_blocked_dates(equipment_id):
    """Block a range of days, both ends included, or open it again (owner only)"""
    # Lock the listing so a double click can't add the same day twice
    equipment = db.session.get(Equipment, equipment_id, with_for_update=True)
    if not equipment or equipment.owner_id != int(get_jwt_identity()):
        return jsonify({'error': 'Equipment not found'}), 404
    
    data = request.get_json()
    start, end, error = parse_dates(data, allow_same_day=True)
    if error:
        return jsonify({'error': error}), 400
    
    BlockedDay.query.filter(BlockedDay.equipment_id == equipment_id, BlockedDay.day.between(start, end)).delete()
    if data.get('blocked'):
        db.session.add_all(
            BlockedDay(equipment_id=equipment_id, day=start + timedelta(days=n)) for n in range((end - start).days + 1)
        )
    db.session.commit()
    return get_blocked_dates(equipment_id)
