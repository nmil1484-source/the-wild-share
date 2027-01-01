import os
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
    # Never reach the real email service
    from src.utils import email_notifications
    email_notifications.ses_client = SimpleNamespace(send_email=lambda **kw: {'MessageId': 'test'})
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
