"""Public profiles and saved listings"""
from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy.exc import IntegrityError

from src.models.booking import Booking
from src.models.equipment import Equipment
from src.models.review import Review
from src.models.saved_item import SavedItem
from src.models.user import db, User
from src.routes.messages import hide_contact_details

user_bp = Blueprint('user', __name__)


@user_bp.route('/users/<int:user_id>', methods=['GET'])
def get_profile(user_id):
    """An owner's public page. People without a public listing don't have one."""
    user = db.session.get(User, user_id)
    listings = Equipment.listed().filter_by(owner_id=user_id).order_by(Equipment.created_at.desc()).all()
    if not user or not listings:
        return jsonify({'error': 'Profile not found'}), 404
    
    reviews = Review.query.filter_by(reviewee_id=user_id).order_by(Review.created_at.desc()).all()
    return jsonify({
        'id': user.id,
        'name': user.public_name,
        'profile_image_url': user.profile_image_url,
        'bio': hide_contact_details(user.bio or ''),
        'city': user.city,
        'state': user.state,
        'is_identity_verified': user.is_identity_verified,
        'member_since': user.created_at.isoformat() if user.created_at else None,
        'average_rating': round(sum(r.owner_rating for r in reviews) / len(reviews), 1) if reviews else 0,
        'review_count': len(reviews),
        'rentals_completed': Booking.query.join(Equipment).filter(
            Equipment.owner_id == user_id, Booking.status == 'completed', Booking.paid_at.isnot(None)).count(),
        'listings': [item.to_dict() for item in listings],
        'reviews': [{**review.to_dict(), 'equipment_name': review.equipment.name} for review in reviews]
    }), 200


@user_bp.route('/saved', methods=['GET'])
@jwt_required()
def get_saved():
    """Saved listings that are still shown, newest first"""
    items = Equipment.listed().join(SavedItem).filter(
        SavedItem.user_id == int(get_jwt_identity())
    ).order_by(SavedItem.created_at.desc()).all()
    return jsonify([item.to_dict() for item in items]), 200


@user_bp.route('/saved/<int:equipment_id>', methods=['PUT'])
@jwt_required()
def save_item(equipment_id):
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment or not equipment.is_public:
        return jsonify({'error': 'Equipment not found'}), 404
    db.session.add(SavedItem(user_id=int(get_jwt_identity()), equipment_id=equipment_id))
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()  # Already saved
    return jsonify({'saved': True}), 200


@user_bp.route('/saved/<int:equipment_id>', methods=['DELETE'])
@jwt_required()
def unsave_item(equipment_id):
    SavedItem.query.filter_by(user_id=int(get_jwt_identity()), equipment_id=equipment_id).delete()
    db.session.commit()
    return jsonify({'saved': False}), 200
