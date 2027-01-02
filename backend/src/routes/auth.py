import hashlib
import os

from flask import Blueprint, current_app, request, jsonify
from itsdangerous import BadSignature, URLSafeTimedSerializer
from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import create_access_token, jwt_required, get_jwt_identity
from src import agreements, photos
from src.models.user import db, User
from src.closing import account_is_busy, close_account
from src.utils.email_notifications import send_password_reset_email

auth_bp = Blueprint('auth', __name__)
# Using werkzeug for password hashing

@auth_bp.route('/register', methods=['POST'])
@auth_bp.route('/signup', methods=['POST'])  # alias kept for older frontends
def register():
    data = request.get_json()
    
    # Validate required fields
    required_fields = ['email', 'password', 'first_name', 'last_name']
    for field in required_fields:
        if field not in data:
            return jsonify({'error': f'{field} is required'}), 400
    
    if len(data['password']) < 8:
        return jsonify({'error': 'Password must be at least 8 characters'}), 400
    
    # Check if user already exists
    if User.query.filter_by(email=data['email']).first():
        return jsonify({'error': 'Email already registered'}), 400
    
    # Hash password
    password_hash = generate_password_hash(data['password'])
    
    # Create new user
    new_user = User(
        email=data['email'],
        password_hash=password_hash,
        first_name=data['first_name'],
        last_name=data['last_name'],
        phone=data.get('phone'),
        user_type=data.get('user_type', 'renter')
    )
    
    db.session.add(new_user)
    db.session.flush()
    try:
        agreements.record('signup', data.get('agreement'), f'{new_user.first_name} {new_user.last_name}', user_id=new_user.id)
    except agreements.AgreementProblem as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400
    db.session.commit()
    
    # Create access token with string identity
    access_token = create_access_token(identity=str(new_user.id))
    
    return jsonify({
        'message': 'User registered successfully',
        'access_token': access_token,
        'user': new_user.to_dict()
    }), 201

@auth_bp.route('/login', methods=['POST'])
def login():
    data = request.get_json()
    
    # Validate required fields
    if 'email' not in data or 'password' not in data:
        return jsonify({'error': 'Email and password are required'}), 400
    
    # Find user
    user = User.query.filter_by(email=data['email']).first()
    
    if not user or not check_password_hash(user.password_hash, data['password']):
        return jsonify({'error': 'Invalid email or password'}), 401
    
    if user.is_banned:
        return jsonify({'error': 'This account has been suspended'}), 403
    
    # Create access token with string identity
    access_token = create_access_token(identity=str(user.id))
    
    return jsonify({
        'message': 'Login successful',
        'access_token': access_token,
        'user': user.to_dict()
    }), 200

@auth_bp.route('/me', methods=['GET'])
@jwt_required()
def get_current_user():
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    return jsonify(user.to_dict()), 200

@auth_bp.route('/profile', methods=['PUT'])
@jwt_required()
def update_profile():
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    data = request.get_json()
    
    # Update allowed fields
    if 'first_name' in data:
        user.first_name = data['first_name']
    if 'last_name' in data:
        user.last_name = data['last_name']
    if 'phone' in data:
        phone = str(data['phone'] or '').strip()
        if len(phone) > User.phone.type.length:
            return jsonify({'error': 'That phone number is too long.'}), 400
        user.phone = phone
    if 'share_phone' in data:
        user.share_phone = data['share_phone'] is True
    if 'user_type' in data:
        user.user_type = data['user_type']
    if 'profile_image_url' in data:
        photos.forget(user.id, [user.profile_image_url], keep=[data['profile_image_url']])
        user.profile_image_url = data['profile_image_url']
    if 'bio' in data:
        user.bio = data['bio']
    if 'address' in data:
        user.address = data['address']
    if 'city' in data:
        user.city = data['city']
    if 'state' in data:
        user.state = data['state']
    if 'zip_code' in data:
        user.zip_code = data['zip_code']
    
    db.session.commit()
    
    return jsonify({
        'message': 'Profile updated successfully',
        'user': user.to_dict()
    }), 200

@auth_bp.route('/delete-account', methods=['DELETE'])
@jwt_required()
def delete_account():
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    if account_is_busy(user):
        return jsonify({'error': 'You have open requests, bookings or payments. Finish or cancel them first.'}), 409
    
    close_account(user)
    db.session.commit()
    
    return jsonify({
        'message': 'Account deleted successfully'
    }), 200


# ==================== PASSWORD RESET ====================

RESET_TOKEN_MAX_AGE = 15 * 60  # seconds
MIN_PASSWORD_LENGTH = 8


def _reset_serializer():
    return URLSafeTimedSerializer(current_app.config['SECRET_KEY'], salt='password-reset')


def _password_fingerprint(user):
    """Changes whenever the password does, which makes each reset link single-use"""
    return hashlib.sha256(user.password_hash.encode()).hexdigest()[:16]


def _user_from_reset_token(token):
    """Return the user a reset token belongs to, or None if it is invalid, expired or used"""
    try:
        data = _reset_serializer().loads(token, max_age=RESET_TOKEN_MAX_AGE)
    except (BadSignature, TypeError):
        return None
    user = db.session.get(User, data['user_id'])
    if not user or _password_fingerprint(user) != data['fingerprint']:
        return None
    return user


@auth_bp.route('/request-password-reset', methods=['POST'])
def request_password_reset():
    data = request.get_json()
    
    if not data.get('email'):
        return jsonify({'error': 'Email is required'}), 400
    
    user = User.query.filter_by(email=data['email']).first()
    
    if user:
        token = _reset_serializer().dumps({
            'user_id': user.id,
            'fingerprint': _password_fingerprint(user)
        })
        frontend_url = os.environ.get('FRONTEND_URL', 'https://thewildshare.com')
        send_password_reset_email(user.email, f'{frontend_url}/reset-password?token={token}')
    
    # Same answer either way, so this can't be used to find out who has an account
    return jsonify({
        'message': 'If an account with that email exists, a password reset link has been sent.'
    }), 200


@auth_bp.route('/reset-password', methods=['POST'])
def reset_password():
    data = request.get_json()
    
    if not data.get('token') or not data.get('new_password'):
        return jsonify({'error': 'Token and new password are required'}), 400
    
    if len(data['new_password']) < MIN_PASSWORD_LENGTH:
        return jsonify({'error': f'Password must be at least {MIN_PASSWORD_LENGTH} characters long'}), 400
    
    user = _user_from_reset_token(data['token'])
    if not user:
        return jsonify({'error': 'Invalid or expired reset token'}), 400
    
    user.password_hash = generate_password_hash(data['new_password'])
    db.session.commit()
    
    return jsonify({
        'message': 'Password reset successful. You can now log in with your new password.'
    }), 200
