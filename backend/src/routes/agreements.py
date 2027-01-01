from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required
from itsdangerous import BadSignature, URLSafeSerializer

from src import agreements
from src.models.agreement import Agreement
from src.models.booking import Booking
from src.models.user import User, db

agreements_bp = Blueprint('agreements', __name__)

MAX_GUESTS = 20
# The stage at which each side accepts
OPEN_STATUS = {'renter': 'unpaid', 'owner': 'pending'}


@agreements_bp.errorhandler(agreements.AgreementProblem)
def problem(e):
    return jsonify({'error': str(e)}), 400


def guest_links():
    return URLSafeSerializer(current_app.config['SECRET_KEY'], salt='release-for-a-guest')


def find_booking(booking_id):
    """The booking and the caller's side of it, or nothing"""
    user_id = int(get_jwt_identity())
    booking = db.session.get(Booking, booking_id)
    if booking and user_id == booking.renter_id:
        return booking, user_id, 'renter'
    if booking and user_id == booking.equipment.owner_id:
        return booking, user_id, 'owner'
    return None, user_id, None


@agreements_bp.route('/agreements', methods=['GET'])
def get_documents():
    """The current wording of every document. Empty while the feature is off."""
    return jsonify({kind: agreements.show(kind) for kind in agreements.DOCUMENTS}), 200


@agreements_bp.route('/bookings/<int:booking_id>/agreements', methods=['GET'])
@jwt_required()
def get_booking_agreements(booking_id):
    """What the caller still has to accept, and what has been accepted"""
    booking, user_id, side = find_booking(booking_id)
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
    needed = agreements.missing(booking, user_id) if booking.status == OPEN_STATUS[side] else []
    accepted = Agreement.query.filter_by(booking_id=booking.id).order_by(Agreement.id).all()
    if side == 'owner' and not booking.paid_at:
        # A typed name is private until the booking is paid, like contact details
        accepted = [agreement for agreement in accepted if agreement.user_id == user_id]
    guests_can_sign = agreements.DOCUMENTS and side == 'renter' and booking.status in ('confirmed', 'active')
    return jsonify({
        'needed': [agreements.show(kind, booking) for kind in needed],
        'accepted': [agreement.to_dict() for agreement in accepted],
        'guest_token': guest_links().dumps(booking.id) if guests_can_sign else None,
    }), 200


@agreements_bp.route('/bookings/<int:booking_id>/agreements/<kind>', methods=['POST'])
@jwt_required()
def accept_for_booking(booking_id, kind):
    booking, user_id, side = find_booking(booking_id)
    if not booking:
        return jsonify({'error': 'Booking not found'}), 404
    if booking.status != OPEN_STATUS[side]:
        return jsonify({'error': 'This booking is no longer waiting for your agreement'}), 400
    if kind in agreements.missing(booking, user_id):
        user = db.session.get(User, user_id)
        agreements.record(kind, request.get_json(), f'{user.first_name} {user.last_name}', booking, user_id=user_id)
        db.session.commit()
    return jsonify({'message': 'Saved'}), 200


@agreements_bp.route('/agreements/guest/<token>', methods=['GET', 'POST'])
def guest_release(token):
    """Another adult who will use the gear accepts the release, through a link from the renter"""
    try:
        booking = db.session.get(Booking, guest_links().loads(token))
    except BadSignature:
        booking = None
    if not booking or not agreements.DOCUMENTS or booking.status not in ('confirmed', 'active'):
        return jsonify({'error': 'This link no longer works. Ask the person who sent it for a new one.'}), 404
    if request.method == 'GET':
        return jsonify(agreements.show('release', booking)), 200
    if Agreement.query.filter_by(booking_id=booking.id, user_id=None).count() >= MAX_GUESTS:
        return jsonify({'error': 'Too many people have signed for this rental. Ask the renter to contact us.'}), 400
    agreements.record('release', request.get_json(), None, booking)
    db.session.commit()
    return jsonify({'message': 'Saved'}), 201
