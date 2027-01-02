"""Agreements stay out of the way while off, and nothing goes ahead without them while on"""
import os

import pytest

from test_rentals import clock, hold, intent_of, rental, run_jobs  # noqa: F401


@pytest.fixture
def switched_on(monkeypatch):
    from src import agreements
    monkeypatch.setattr(agreements, 'DOCUMENTS', {kind: agreements.read_document(kind) for kind in agreements.KINDS})


def answer(document, **changes):
    return {'fingerprint': document['fingerprint'], 'checks': [True] * len(document['checks']), 'name': 'Ana Maria Lee', **changes}


def needed(rental, who):
    return rental.call(who, 'GET', f'/api/bookings/{rental.id}/agreements')[1]['needed']


def accept(rental, who, document, **changes):
    return rental.call(who, 'POST', f"/api/bookings/{rental.id}/agreements/{document['kind']}", **answer(document, **changes))


def stored(rental, **filters):
    from src.models.agreement import Agreement
    with rental.app.app_context():
        return [(a.kind, a.signer_name, a.text, a.network_address) for a in Agreement.query.filter_by(**filters).order_by(Agreement.id)]


def test_off_by_default_and_never_on_with_sample_wording(client, rental, monkeypatch):
    from src import agreements
    assert client.get('/api/agreements').get_json() == {}
    assert needed(rental, rental.renter) == []
    hold(rental)
    assert rental.set(rental.owner, 'confirmed')[0] == 200
    assert stored(rental, booking_id=rental.id) == []
    monkeypatch.setenv('AGREEMENTS_ON', 'true')
    with pytest.raises(RuntimeError, match='sample wording'):
        agreements.load_documents()


def test_signup_and_listing_need_a_ticked_current_agreement(app, client, signup, monkeypatch, rental, switched_on):
    shown = client.get('/api/agreements').get_json()
    person = {'email': f'{os.urandom(4).hex()}@example.test', 'password': 'first-password', 'first_name': 'New', 'last_name': 'Person', 'user_type': 'both'}
    for bad in (None, 'yes', answer(shown['signup'], checks=[False]), answer(shown['signup'], checks=[]), answer(shown['signup'], fingerprint='old')):
        assert client.post('/api/auth/register', json={**person, 'agreement': bad}).status_code == 400
    r = client.post('/api/auth/register', json={**person, 'agreement': answer(shown['signup'])})
    assert r.status_code == 201
    assert [row[:2] for row in stored(rental, user_id=r.get_json()['user']['id'])] == [('signup', 'New Person')]

    item = {'name': 'Stove', 'description': 'Gas', 'category': 'camping', 'daily_price': 9}
    assert rental.call(rental.owner, 'POST', '/api/equipment', **item)[0] == 400
    code, body = rental.call(rental.owner, 'POST', '/api/equipment', **item, agreement=answer(shown['listing']))
    assert code == 201
    assert len(stored(rental, equipment_id=body['equipment']['id'])) == 1


def test_a_rental_needs_every_signature(client, rental, switched_on, monkeypatch):
    sent = []
    from src.utils import email_notifications
    monkeypatch.setattr(email_notifications, 'send_email', lambda to, subject, html, text=None: sent.append((to, text)))
    renter, owner = rental.renter, rental.owner
    assert rental.pay()[0] == 400
    assert rental.call(rental.admin, 'GET', f'/api/bookings/{rental.id}/agreements')[0] == 404

    documents = needed(rental, renter)
    assert [d['kind'] for d in documents] == ['rental', 'release', 'card']
    assert '2099-03-01 to 2099-03-03' in documents[1]['body'] and '$50.00' in documents[2]['checks'][0]
    assert f"${rental.get()['late_daily_fee']:.2f} for each late day, for up to 3 days" in documents[2]['checks'][0]
    release = documents[1]
    assert accept(rental, renter, release, name=' ')[0] == 400
    assert accept(rental, renter, release, checks=[True, True, False])[0] == 400
    assert accept(rental, renter, release, fingerprint='old')[0] == 400
    assert accept(rental, owner, documents[0])[0] == 400  # not the owner's turn yet
    for document in documents:
        assert rental.pay()[0] == 400
        assert accept(rental, renter, document)[0] == 200
    assert accept(rental, renter, release)[0] == 200  # a second press stores nothing new
    hold(rental)

    assert rental.set(owner, 'confirmed')[0] == 409
    assert intent_of(rental, rental.id).status == 'requires_capture'
    code, before = rental.call(owner, 'GET', f'/api/bookings/{rental.id}/agreements')
    assert before['accepted'] == []  # the renter's full name stays private until paid
    assert accept(rental, owner, before['needed'][0])[0] == 200
    assert rental.set(owner, 'confirmed')[0] == 200

    rows = stored(rental, booking_id=rental.id)
    assert [row[:2] for row in rows] == [('rental', 'renter Test'), ('release', 'Ana Maria Lee'), ('card', 'renter Test'), ('rental', 'owner Test')]
    assert '[x] I understand that this gear can injure or kill me' in rows[1][2] and rows[1][3]
    assert [to for to, _ in sent] == [renter.email, owner.email] and 'Accepted by Ana Maria Lee' in sent[1][1]


def test_another_adult_signs_through_a_link(client, rental, switched_on):
    for document in needed(rental, rental.renter):
        accept(rental, rental.renter, document)
    page = lambda who: rental.call(who, 'GET', f'/api/bookings/{rental.id}/agreements')[1]
    assert page(rental.renter)['guest_token'] is None
    hold(rental)
    accept(rental, rental.owner, needed(rental, rental.owner)[0])
    rental.set(rental.owner, 'confirmed')
    token = page(rental.renter)['guest_token']
    assert page(rental.owner)['guest_token'] is None
    url = f'/api/agreements/guest/{token}'
    assert client.get('/api/agreements/guest/wrong').status_code == 404
    document = client.get(url).get_json()
    assert client.post(url, json=answer(document, name='')).status_code == 400
    assert client.post(url, json=answer(document, name='Sam Guest')).status_code == 201
    assert stored(rental, booking_id=rental.id, user_id=None)[0][1] == 'Sam Guest'
    rental.set(rental.renter, 'cancelled')
    assert client.get(url).status_code == 404


def test_a_hold_from_before_the_switch_waits_for_signatures(rental, monkeypatch):
    from src import agreements
    rental.pay()
    intent_of(rental, rental.id).status = 'requires_capture'
    monkeypatch.setattr(agreements, 'DOCUMENTS', {kind: agreements.read_document(kind) for kind in agreements.KINDS})
    assert run_jobs(rental) == 0
    assert rental.get()['status'] == 'unpaid'
    for document in needed(rental, rental.renter):
        accept(rental, rental.renter, document)
    assert rental.pay()[1]['booking']['status'] == 'pending'


def test_the_card_agreement_is_needed_without_a_damage_limit(client, rental, switched_on):
    from src.models.booking import Booking, db
    with client.application.app_context():
        db.session.get(Booking, rental.id).deposit_amount = 0
        db.session.commit()
    documents = needed(rental, rental.renter)
    assert [d['kind'] for d in documents] == ['rental', 'release', 'card']
    for document in documents[:2]:
        accept(rental, rental.renter, document)
    assert rental.pay()[0] == 400
    accept(rental, rental.renter, documents[2])
    assert rental.pay()[0] == 200
