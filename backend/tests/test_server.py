"""Run from the repository root: pip install pytest && python -m pytest backend/tests

Uses a throwaway SQLite database, or TEST_DATABASE_URL if that is set.
"""
import os
import re
import subprocess
import sys
from types import SimpleNamespace

import pytest

from conftest import ROOT
from helpers import post_item, update_user


def test_health(client):
    assert client.get('/health').status_code == 200


def test_server_refuses_to_start_without_secrets(tmp_path):
    env = {k: v for k, v in os.environ.items() if k not in ('SECRET_KEY', 'JWT_SECRET_KEY')}
    env['DATABASE_URL'] = f'sqlite:///{tmp_path}/x.db'
    result = subprocess.run([sys.executable, '-c', 'import wsgi'], cwd=ROOT, env=env,
                            capture_output=True, text=True)
    assert result.returncode != 0
    assert 'SECRET_KEY is not set' in result.stderr


def test_new_accounts_are_not_admins(client, signup):
    user = signup('renter')
    assert user.user['is_admin'] is False
    for url in ('/api/admin/users', '/api/admin/stats', '/api/admin/dashboard/stats'):
        assert client.get(url, headers=user.headers).status_code == 403
    assert client.get('/api/admin/stats').status_code == 401


@pytest.mark.parametrize('url', [
    '/api/admin/reset-database', '/api/admin/make-admin',
    '/api/verify-identity', '/api/verify-identity/complete', '/api/update-trust-level'])
def test_removed_endpoints(client, signup, url):
    assert client.post(url, json={}, headers=signup('x').headers).status_code == 404


def test_admin_actions(app, client, signup):
    admin, member = signup('admin'), signup('member')
    update_user(app, admin.id, is_admin=True)
    item = post_item(client, member)
    assert client.get(f'/api/admin/users?search={member.email}', headers=admin.headers).get_json()['total'] == 1
    assert client.post(f'/api/admin/equipment/{item}/approve', headers=admin.headers).status_code == 200
    assert client.post(f'/api/admin/equipment/{item}/reject', json={}, headers=admin.headers).status_code == 400
    assert client.post(f'/api/admin/equipment/{item}/reject', json={'reason': 'Blurry'}, headers=admin.headers).status_code == 200
    assert client.post(f'/api/admin/users/{member.id}/ban', json={}, headers=admin.headers).status_code == 200
    login = {'email': member.email, 'password': 'first-password'}
    assert client.post('/api/auth/login', json=login).status_code == 403
    assert client.post(f'/api/admin/users/{member.id}/unban', headers=admin.headers).status_code == 200
    assert client.post('/api/auth/login', json=login).status_code == 200
    assert client.delete(f'/api/admin/equipment/{item}', headers=admin.headers).status_code == 200
    assert client.delete(f'/api/admin/users/{member.id}', headers=admin.headers).status_code == 200


def test_listing_hides_owner_phone(client, signup):
    item = post_item(client, signup('owner'))
    assert 'phone' not in client.get(f'/api/equipment/{item}').get_json()['owner']


def test_upload_rejects_other_file_types(client, signup):
    user = signup('owner')
    for extension in ('html', 'svg', '/../../x.py'):
        r = client.post('/api/upload/image', headers=user.headers,
                        json={'image': 'aGk=', 'extension': extension})
        assert r.status_code == 400


def test_password_reset_link_works_once(client, signup, monkeypatch):
    from src.routes import auth
    sent = []
    monkeypatch.setattr(auth, 'send_password_reset_email', lambda to, link: sent.append(link))
    user = signup('owner')
    assert client.post('/api/auth/request-password-reset', json={'email': 'nobody@example.test'}).status_code == 200
    assert sent == []
    assert client.post('/api/auth/request-password-reset', json={'email': user.email}).status_code == 200
    token = re.search(r'token=(.+)', sent[0]).group(1)
    body = {'token': token, 'new_password': 'second-password'}
    assert client.post('/api/auth/reset-password', json={**body, 'token': token + 'x'}).status_code == 400
    assert client.post('/api/auth/reset-password', json=body).status_code == 200
    assert client.post('/api/auth/reset-password', json=body).status_code == 400
    assert client.post('/api/auth/login', json={
        'email': user.email, 'password': 'second-password'}).status_code == 200


def test_login_attempts_are_limited_per_account(app, client):
    from src.main import limiter
    limiter.enabled = True
    try:
        def login(email):
            return client.post('/api/auth/login', json={'email': email, 'password': 'x'}).status_code
        assert [login('limited@example.test') for _ in range(11)] == [401] * 10 + [429]
        assert login('someone-else@example.test') == 401
    finally:
        limiter.enabled = False


def test_paid_boost_counts_once_and_moves_listing_up(client, signup, monkeypatch):
    import stripe
    owner, other = signup('owner'), signup('other')
    boosted, newer = post_item(client, owner), post_item(client, other)
    session = SimpleNamespace(id=f'cs_{boosted}', payment_status='unpaid', metadata={
        'user_id': str(owner.id), 'equipment_id': str(boosted), 'boost_type': 'boost_7_days'})
    monkeypatch.setattr(stripe.checkout.Session, 'retrieve', lambda _id: session)

    def finish(who):
        return client.post('/api/boost/success', json={'session_id': session.id}, headers=who.headers)

    assert finish(owner).status_code == 400
    session.payment_status = 'paid'
    assert finish(other).status_code == 403
    first, second = finish(owner), finish(owner)
    assert first.status_code == second.status_code == 200
    assert first.get_json()['expires_at'] == second.get_json()['expires_at']
    items = client.get('/api/equipment').get_json()['equipment']
    order = [i['id'] for i in items]
    assert order.index(boosted) < order.index(newer)
    assert items[order.index(boosted)]['is_boosted'] is True


def test_boost_purchase_sends_owner_to_stripe(client, signup, monkeypatch):
    import stripe
    owner = signup('owner')
    sent = {}
    monkeypatch.setattr(stripe.Customer, 'create', lambda **kw: SimpleNamespace(id='cus_1'))
    monkeypatch.setattr(stripe.checkout.Session, 'create', lambda **kw: sent.update(kw) or SimpleNamespace(
        id='cs_1', url='https://checkout.stripe.test/x'))
    assert client.post('/api/boost/purchase', headers=owner.headers, json={}).get_json()['error'] == 'Boosts are not for sale yet'
    monkeypatch.setenv('BOOSTS_ON', 'true')
    r = client.post('/api/boost/purchase', headers=owner.headers,
                    json={'equipment_id': post_item(client, owner), 'boost_type': 'boost_7_days'})
    assert r.get_json()['checkout_url'] == 'https://checkout.stripe.test/x'
    assert sent['line_items'][0]['price_data']['unit_amount'] == 299

    def fail(**kw):
        raise stripe.StripeError('down')
    monkeypatch.setattr(stripe.checkout.Session, 'create', fail)
    r = client.post('/api/boost/purchase', headers=owner.headers,
                    json={'equipment_id': post_item(client, owner), 'boost_type': 'boost_7_days'})
    assert r.status_code == 400


def test_signed_webhook_activates_a_boost_once(client, signup, monkeypatch):
    import hashlib
    import hmac
    import json
    import time
    owner = signup('owner')
    item = post_item(client, owner)
    monkeypatch.setenv('STRIPE_WEBHOOK_SECRET', 'whsec_test')
    body = json.dumps({'id': 'evt_1', 'object': 'event', 'type': 'checkout.session.completed', 'data': {'object': {
        'id': f'cs_hook_{item}', 'object': 'checkout.session', 'payment_status': 'paid',
        'metadata': {'user_id': str(owner.id), 'equipment_id': str(item), 'boost_type': 'homepage_featured'}}}})

    def send(secret):
        now = int(time.time())
        signature = hmac.new(secret.encode(), f'{now}.{body}'.encode(), hashlib.sha256).hexdigest()
        return client.post('/api/boost/webhook', data=body,
                           headers={'Stripe-Signature': f't={now},v1={signature}'}).status_code

    def listing():
        return client.get(f'/api/equipment/{item}').get_json()

    assert send('wrong') == 400
    assert listing()['is_homepage_featured'] is False
    assert send('whsec_test') == 200
    first = listing()
    assert first['is_homepage_featured'] is True
    assert send('whsec_test') == 200
    assert listing()['homepage_featured_expires_at'] == first['homepage_featured_expires_at']


def test_a_short_password_is_refused(client):
    account = {'email': 'short@example.test', 'first_name': 'Sam', 'last_name': 'Lee'}
    r = client.post('/api/auth/register', json={**account, 'password': '1234567'})
    assert r.status_code == 400 and '8 characters' in r.get_json()['error']
    assert client.post('/api/auth/register', json={**account, 'password': '12345678'}).status_code == 201
