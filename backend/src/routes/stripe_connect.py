"""
Connecting an owner's bank account, so they can be paid.

Uses Stripe's Accounts v2. Owners only receive transfers, so they are set up as recipients and
never asked for what Stripe needs from people who take card payments themselves.
"""
import os

import stripe
from flask import Blueprint, jsonify
from flask_jwt_extended import get_jwt_identity, jwt_required

from src.models.user import User, db

stripe_connect_bp = Blueprint('stripe_connect', __name__)

# These calls are newer than the installed library, so they name their own version
API_VERSION = '2026-12-16.endive'


def accounts_api(method, path, **params):
    """One Accounts v2 call. Raises stripe.StripeError like the rest of the library."""
    client = stripe.StripeClient(os.environ.get('STRIPE_SECRET_KEY') or 'sk_test_placeholder', stripe_version=API_VERSION)
    response = client.raw_request(method, f'/v2/core/{path}', **params)
    return response.data


def frontend_url():
    return os.environ.get('FRONTEND_URL', 'https://thewildshare.com')


def stripe_problem(error, message):
    db.session.rollback()
    print(f'Stripe account error: {error}')
    return jsonify({'error': message}), 502


def can_be_paid(account):
    """Stripe lets us transfer money to this account"""
    try:
        status = account['configuration']['recipient']['capabilities']['stripe_balance']['stripe_transfers']['status']
    except (KeyError, TypeError):
        return False
    return status == 'active'


@stripe_connect_bp.route('/create-onboarding-link', methods=['POST'])
@jwt_required()
def create_onboarding_link():
    """Send an owner to Stripe to connect a bank account, creating their Stripe account if needed"""
    user = db.session.get(User, int(get_jwt_identity()), with_for_update=True)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    if user.user_type not in ['owner', 'both']:
        return jsonify({'error': 'Only equipment owners can receive payouts'}), 403
    
    try:
        if not user.stripe_account_id:
            account = accounts_api(
                'post', 'accounts',
                contact_email=user.email,
                display_name=f'{user.first_name} {user.last_name}',
                identity={'country': 'US', 'entity_type': 'individual'},
                dashboard='express',
                # The site pays Stripe's fees and covers an owner's negative balance
                defaults={
                    'responsibilities': {'fees_collector': 'application', 'losses_collector': 'application'},
                    # Answers Stripe's questions about the owner's "business", so they don't have to
                    'profile': {
                        'business_url': f'{frontend_url()}/people/{user.id}',
                        'product_description': 'Rents out their own outdoor gear to people nearby on The Wild Share',
                    },
                },
                configuration={'recipient': {'capabilities': {'stripe_balance': {'stripe_transfers': {'requested': True}}}}},
            )
            user.stripe_account_id = account['id']
        db.session.commit()
        
        link = accounts_api('post', 'account_links', account=user.stripe_account_id, use_case={
            'type': 'account_onboarding',
            'account_onboarding': {
                'refresh_url': f'{frontend_url()}/?payouts=retry',
                'return_url': f'{frontend_url()}/?payouts=done',
            },
        })
    except stripe.StripeError as e:
        return stripe_problem(e, 'We could not open the bank setup page. Please try again.')
    
    return jsonify({'onboarding_url': link['url']}), 200


@stripe_connect_bp.route('/check-onboarding-status', methods=['GET'])
@jwt_required()
def check_onboarding_status():
    """Ask Stripe whether the owner can be paid, and remember the answer"""
    user = db.session.get(User, int(get_jwt_identity()))
    
    if not user or not user.stripe_account_id:
        return jsonify({'onboarding_complete': False, 'has_account': False}), 200
    
    try:
        account = accounts_api('get', f'accounts/{user.stripe_account_id}?include[0]=configuration.recipient')
    except stripe.StripeError as e:
        return stripe_problem(e, 'We could not check your payouts. Please try again.')
    
    user.stripe_onboarding_complete = can_be_paid(account)
    db.session.commit()
    return jsonify({'onboarding_complete': user.stripe_onboarding_complete, 'has_account': True}), 200


@stripe_connect_bp.route('/dashboard-link', methods=['POST'])
@jwt_required()
def create_dashboard_link():
    """A one-time link to the owner's payouts on Stripe"""
    user = db.session.get(User, int(get_jwt_identity()))
    
    if not user or not user.stripe_account_id:
        return jsonify({'error': 'Connect a bank account first'}), 404
    
    try:
        link = accounts_api('post', 'account_links', account=user.stripe_account_id, use_case={
            'type': 'account_dashboard',
            'account_dashboard': {'refresh_url': f'{frontend_url()}/equipment'},
        })
    except stripe.StripeError as e:
        return stripe_problem(e, 'We could not open your Stripe payouts. Please try again.')
    
    return jsonify({'dashboard_url': link['url']}), 200
