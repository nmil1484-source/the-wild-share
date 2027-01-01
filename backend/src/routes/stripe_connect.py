from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
import stripe
import os
from src.models.user import db, User

stripe_connect_bp = Blueprint('stripe_connect', __name__)

stripe.api_key = os.environ.get('STRIPE_SECRET_KEY', 'sk_test_placeholder')

@stripe_connect_bp.route('/create-onboarding-link', methods=['POST'])
@jwt_required()
def create_onboarding_link():
    """Send an owner to Stripe to connect a bank account, creating their Stripe account if needed"""
    user = db.session.get(User, int(get_jwt_identity()), with_for_update=True)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    if user.user_type not in ['owner', 'both']:
        return jsonify({'error': 'Only equipment owners can receive payouts'}), 403
    
    frontend_url = os.environ.get('FRONTEND_URL', 'https://thewildshare.com')
    
    try:
        if not user.stripe_account_id:
            account = stripe.Account.create(
                type='express',
                country='US',
                email=user.email,
                capabilities={
                    'card_payments': {'requested': True},
                    'transfers': {'requested': True},
                },
                business_type='individual',
                business_profile={'product_description': 'Outdoor equipment rental'}
            )
            user.stripe_account_id = account.id
        db.session.commit()
        
        account_link = stripe.AccountLink.create(
            account=user.stripe_account_id,
            refresh_url=f'{frontend_url}/?payouts=retry',
            return_url=f'{frontend_url}/?payouts=done',
            type='account_onboarding',
        )
    except stripe.StripeError as e:
        db.session.rollback()
        return jsonify({
            'error': 'We could not open the bank setup page. Please try again.',
            'message': str(e)
        }), 502
    
    return jsonify({'onboarding_url': account_link.url}), 200

@stripe_connect_bp.route('/check-onboarding-status', methods=['GET'])
@jwt_required()
def check_onboarding_status():
    """Check if owner has completed Stripe onboarding"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user or not user.stripe_account_id:
        return jsonify({
            'onboarding_complete': False,
            'has_account': False
        }), 200
    
    try:
        # Retrieve account details from Stripe
        account = stripe.Account.retrieve(user.stripe_account_id)
        
        # Check if charges and payouts are enabled
        charges_enabled = account.charges_enabled
        payouts_enabled = account.payouts_enabled
        details_submitted = account.details_submitted
        
        onboarding_complete = charges_enabled and payouts_enabled and details_submitted
        
        # Update user record
        if onboarding_complete != user.stripe_onboarding_complete:
            user.stripe_onboarding_complete = onboarding_complete
            db.session.commit()
        
        return jsonify({
            'onboarding_complete': onboarding_complete,
            'has_account': True,
            'charges_enabled': charges_enabled,
            'payouts_enabled': payouts_enabled,
            'details_submitted': details_submitted
        }), 200
        
    except stripe.StripeError as e:
        return jsonify({
            'error': 'Failed to check onboarding status',
            'message': str(e)
        }), 500

@stripe_connect_bp.route('/dashboard-link', methods=['POST'])
@jwt_required()
def create_dashboard_link():
    """Create a link to Stripe Express Dashboard for owner to manage their account"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user or not user.stripe_account_id:
        return jsonify({'error': 'No Connect account found'}), 404
    
    try:
        # Create login link to Stripe Express Dashboard
        login_link = stripe.Account.create_login_link(user.stripe_account_id)
        
        return jsonify({
            'dashboard_url': login_link.url
        }), 200
        
    except stripe.StripeError as e:
        return jsonify({
            'error': 'Failed to create dashboard link',
            'message': str(e)
        }), 500

