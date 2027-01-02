from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from src.models.user import db, User
from src.models.booking import Booking

verification_bp = Blueprint('verification', __name__)

# Trust level thresholds
TRUST_LEVELS = {
    'new': {'min_rentals': 0, 'max_price': 100, 'label': 'New Renter'},
    'bronze': {'min_rentals': 1, 'max_price': 200, 'label': 'Bronze'},
    'silver': {'min_rentals': 4, 'max_price': 500, 'label': 'Silver'},
    'gold': {'min_rentals': 11, 'max_price': 999999, 'label': 'Gold'}
}

def calculate_trust_level(completed_rentals, is_verified=False):
    """Calculate trust level based on completed rentals"""
    if is_verified:
        return 'gold'  # Verified users get gold immediately
    
    if completed_rentals >= 11:
        return 'gold'
    elif completed_rentals >= 4:
        return 'silver'
    elif completed_rentals >= 1:
        return 'bronze'
    else:
        return 'new'

IDENTITY_CHECK_ABOVE = 500  # dollars of damage limit


def needs_identity_check(renter, equipment):
    """Expensive gear goes only to people whose ID we checked, however often they rented before"""
    return (equipment.security_deposit or 0) > IDENTITY_CHECK_ABOVE and not renter.is_identity_verified

def record_completed_rental(renter):
    """Update a renter's completed rentals and trust level (the caller commits)"""
    db.session.flush()
    renter.completed_rentals = Booking.query.filter_by(renter_id=renter.id, status='completed').count()
    renter.trust_level = calculate_trust_level(
        renter.completed_rentals,
        renter.is_identity_verified or renter.is_credit_checked
    )

def can_rent_equipment(user, equipment_price):
    """Check if user's trust level allows renting this equipment"""
    trust_info = TRUST_LEVELS.get(user.trust_level, TRUST_LEVELS['new'])
    
    # Verified or credit-checked users can rent anything
    if user.is_identity_verified or user.is_credit_checked:
        return True, None
    
    # Check price limit for trust level
    if equipment_price > trust_info['max_price']:
        return False, f"Your trust level ({trust_info['label']}) limits rentals to ${trust_info['max_price']}/day. This item is ${equipment_price}/day. Complete more rentals or verify your identity to unlock higher-value items."
    
    return True, None

@verification_bp.route('/trust-info', methods=['GET'])
@jwt_required()
def get_trust_info():
    """Get current user's trust level and requirements"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    current_level = TRUST_LEVELS.get(user.trust_level, TRUST_LEVELS['new'])
    
    # Calculate next level
    next_level = None
    if user.trust_level == 'new':
        next_level = {'level': 'bronze', 'rentals_needed': 1 - user.completed_rentals}
    elif user.trust_level == 'bronze':
        next_level = {'level': 'silver', 'rentals_needed': 4 - user.completed_rentals}
    elif user.trust_level == 'silver':
        next_level = {'level': 'gold', 'rentals_needed': 11 - user.completed_rentals}
    
    return jsonify({
        'trust_level': user.trust_level,
        'trust_label': current_level['label'],
        'completed_rentals': user.completed_rentals,
        'max_daily_price': current_level['max_price'],
        'is_verified': user.is_identity_verified or user.is_credit_checked,
        'next_level': next_level,
        'benefits': {
            'new': 'Rent items up to $100/day',
            'bronze': 'Rent items up to $200/day (1+ completed rentals)',
            'silver': 'Rent items up to $500/day (4+ completed rentals)',
            'gold': 'Rent any item (11+ completed rentals or verified)',
            'verified': 'Rent any item immediately (identity or credit check)'
        }
    }), 200

@verification_bp.route('/check-rental-eligibility', methods=['POST'])
@jwt_required()
def check_rental_eligibility():
    """Check if user can rent a specific equipment"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    data = request.get_json()
    equipment_price = data.get('daily_price')
    
    if not equipment_price:
        return jsonify({'error': 'daily_price required'}), 400
    
    can_rent, message = can_rent_equipment(user, float(equipment_price))
    
    return jsonify({
        'can_rent': can_rent,
        'message': message,
        'user_trust_level': user.trust_level,
        'user_max_price': TRUST_LEVELS[user.trust_level]['max_price'],
        'equipment_price': equipment_price,
        'suggestion': 'Complete more rentals or verify your identity to unlock this item.' if not can_rent else None
    }), 200

@verification_bp.route('/trust-levels', methods=['GET'])
def get_trust_levels():
    """Get information about all trust levels"""
    return jsonify({
        'levels': [
            {
                'level': 'new',
                'label': 'New Renter',
                'min_rentals': 0,
                'max_daily_price': 100,
                'description': 'Start small and build your reputation'
            },
            {
                'level': 'bronze',
                'label': 'Bronze',
                'min_rentals': 1,
                'max_daily_price': 200,
                'description': 'Complete 1 rental to unlock'
            },
            {
                'level': 'silver',
                'label': 'Silver',
                'min_rentals': 4,
                'max_daily_price': 500,
                'description': 'Complete 4 rentals to unlock'
            },
            {
                'level': 'gold',
                'label': 'Gold',
                'min_rentals': 11,
                'max_daily_price': 999999,
                'description': 'Complete 11 rentals or verify identity'
            },
            {
                'level': 'verified',
                'label': 'Verified',
                'min_rentals': 0,
                'max_daily_price': 999999,
                'description': 'Pass identity or credit check to unlock immediately'
            }
        ]
    }), 200

