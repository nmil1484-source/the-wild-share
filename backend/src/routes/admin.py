from flask import Blueprint, jsonify
from src.models.user import User
from src.models.equipment import Equipment
from src.models.booking import Booking
from src.models.message import Message
from src.models.review import Review
from src.models.identity_verification import IdentityVerification
from src.routes.admin_moderation import admin_required

admin_bp = Blueprint('admin', __name__)

@admin_bp.route('/admin/stats', methods=['GET'])
@admin_required
def get_stats():
    """
    Get current database statistics
    """
    try:
        stats = {
            'users': User.query.count(),
            'equipment': Equipment.query.count(),
            'bookings': Booking.query.count(),
            'messages': Message.query.count(),
            'reviews': Review.query.count(),
            'identity_verifications': IdentityVerification.query.count()
        }
        
        return jsonify({
            'success': True,
            'stats': stats,
            'total_records': sum(stats.values())
        }), 200
        
    except Exception as e:
        return jsonify({
            'error': f'Failed to get stats: {str(e)}'
        }), 500

