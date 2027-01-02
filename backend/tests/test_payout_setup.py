"""Bank setup against a small local stand-in for Stripe's Accounts v2, to check what is really sent"""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from types import SimpleNamespace

import pytest


@pytest.fixture
def accounts(monkeypatch):
    import stripe
    import wsgi  # noqa: F401  (puts src on the path)
    calls, reply = [], SimpleNamespace(status='pending', fail=False)

    class Handler(BaseHTTPRequestHandler):
        def answer(self):
            body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
            calls.append((self.command, self.path, json.loads(body or '{}'), self.headers['Stripe-Version']))
            if reply.fail:
                data, code = {'error': {'code': 'connect_profile_not_submitted', 'message': 'private detail'}}, 400
            elif 'account_links' in self.path:
                data, code = {'url': 'https://accounts.stripe.test/x'}, 200
            else:
                capability = {'stripe_balance': {'stripe_transfers': {'status': reply.status}}}
                data, code = {'id': 'acct_new', 'configuration': {'recipient': {'capabilities': capability}}}, 200
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())
        do_GET = do_POST = answer

        def log_message(self, *args):
            pass

    server = HTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    real = stripe.StripeClient
    monkeypatch.setenv('NO_PROXY', '127.0.0.1')
    monkeypatch.setattr(stripe, 'StripeClient', lambda key, **kw: real(
        key, base_addresses={'api': f'http://127.0.0.1:{server.server_port}'}, **kw))
    yield SimpleNamespace(calls=calls, reply=reply)
    server.shutdown()
    server.server_close()


def test_bank_setup_creates_one_recipient_account(client, signup, accounts):
    owner = signup('owner')
    for _ in range(2):
        r = client.post('/api/stripe/create-onboarding-link', headers=owner.headers)
        assert r.get_json() == {'onboarding_url': 'https://accounts.stripe.test/x'}
    assert [call[:2] for call in accounts.calls] == [
        ('POST', '/v2/core/accounts'), ('POST', '/v2/core/account_links'), ('POST', '/v2/core/account_links')]
    _, _, account, version = accounts.calls[0]
    assert version == '2026-12-16.endive'
    assert account['contact_email'] == owner.email and account['dashboard'] == 'express'
    assert account['defaults']['profile']['business_url'] == f'https://thewildshare.com/people/{owner.id}'
    assert account['defaults']['profile']['product_description']
    assert account['configuration'] == {'recipient': {'capabilities': {'stripe_balance': {'stripe_transfers': {'requested': True}}}}}
    assert accounts.calls[1][2]['use_case']['type'] == 'account_onboarding'

    r = client.post('/api/stripe/dashboard-link', headers=owner.headers)
    assert r.get_json() == {'dashboard_url': 'https://accounts.stripe.test/x'}
    assert accounts.calls[-1][2] == {'account': 'acct_new', 'use_case': {
        'type': 'account_dashboard', 'account_dashboard': {'refresh_url': 'https://thewildshare.com/equipment'}}}


def test_owner_is_ready_only_while_stripe_allows_transfers(client, signup, accounts):
    owner = signup('owner')
    status = lambda: client.get('/api/stripe/check-onboarding-status', headers=owner.headers)
    assert status().get_json() == {'onboarding_complete': False, 'has_account': False}
    client.post('/api/stripe/create-onboarding-link', headers=owner.headers)
    for value, ready in (('pending', False), ('active', True), ('restricted', False)):
        accounts.reply.status = value
        assert status().get_json() == {'onboarding_complete': ready, 'has_account': True}
    assert accounts.calls[-1][1] == '/v2/core/accounts/acct_new?include%5B0%5D=configuration.recipient'


def test_a_stripe_problem_is_explained_without_its_details(client, signup, accounts):
    owner = signup('owner')
    accounts.reply.fail = True
    r = client.post('/api/stripe/create-onboarding-link', headers=owner.headers)
    assert r.status_code == 502 and 'private detail' not in r.get_data(as_text=True)
    accounts.reply.fail = False
    assert client.post('/api/stripe/create-onboarding-link', headers=owner.headers).status_code == 200
