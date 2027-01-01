"""Run from the repository root: pip install pytest && python -m pytest backend/tests

Uses a throwaway SQLite database, or TEST_DATABASE_URL if that is set.
"""
import os
import re
import subprocess
import sys
from types import SimpleNamespace

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)


@pytest.fixture(scope='session')
def app(tmp_path_factory):
    path = tmp_path_factory.mktemp('db') / 'test.db'
    os.environ['DATABASE_URL'] = os.environ.get('TEST_DATABASE_URL', f'sqlite:///{path}')
    os.environ['SECRET_KEY'] = 'test-secret-key-test-secret-key-1'
    os.environ['JWT_SECRET_KEY'] = 'test-jwt-key-test-jwt-key-test-jwt'
    import wsgi
    from src.main import limiter
    limiter.enabled = False
    return wsgi.app


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def signup(client):
    def _signup(name):
        email = f'{name}-{os.urandom(4).hex()}@example.test'
        r = client.post('/api/auth/register', json={
            'email': email, 'password': 'first-password', 'first_name': name,
            'last_name': 'Test', 'phone': '555-0100', 'user_type': 'both', 'is_admin': True})
        assert r.status_code == 201
        body = r.get_json()
        return SimpleNamespace(
            id=body['user']['id'], email=email, user=body['user'],
            headers={'Authorization': f"Bearer {body['access_token']}"})
    return _signup


def update_user(app, user_id, **values):
    from src.models.user import User, db
    with app.app_context():
        db.session.query(User).filter_by(id=user_id).update(values)
        db.session.commit()


def post_item(client, owner):
    r = client.post('/api/equipment', headers=owner.headers, json={
        'name': 'Tent', 'description': 'Sleeps four', 'category': 'camping', 'daily_price': 40})
    assert r.status_code == 201
    return r.get_json()['equipment']['id']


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
    assert client.get(f'/api/admin/users/{member.id}', headers=admin.headers).status_code == 200
    assert client.post(f'/api/admin/equipment/{item}/approve', headers=admin.headers).status_code == 200
    assert client.post(f'/api/admin/equipment/{item}/reject', json={}, headers=admin.headers).status_code == 200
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


def test_payment_is_confirmed_only_when_stripe_says_so(app, client, signup, monkeypatch):
    import stripe
    owner, renter = signup('owner'), signup('renter')
    update_user(app, owner.id, stripe_account_id='acct_test', stripe_onboarding_complete=True)
    item = post_item(client, owner)
    booking = client.post('/api/bookings', headers=renter.headers, json={
        'equipment_id': item, 'start_date': '2099-03-01', 'end_date': '2099-03-03'}).get_json()['booking']
    intent = SimpleNamespace(id=f"pi_{booking['id']}", client_secret='x', status='requires_payment_method')
    monkeypatch.setattr(stripe.PaymentIntent, 'create', lambda **kw: intent)
    monkeypatch.setattr(stripe.PaymentIntent, 'retrieve', lambda _id: intent)
    assert client.post('/api/create-payment-intent', headers=renter.headers,
                       json={'booking_id': booking['id']}).status_code == 200

    def confirm(who):
        return client.post('/api/confirm-payment', headers=who.headers, json={'payment_intent_id': intent.id})

    def status():
        return client.get(f"/api/bookings/{booking['id']}", headers=renter.headers).get_json()['status']

    assert confirm(renter).status_code == 400
    assert status() == 'pending'
    intent.status = 'succeeded'
    assert confirm(owner).status_code == 403
    assert confirm(renter).status_code == 200
    assert status() == 'confirmed'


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
