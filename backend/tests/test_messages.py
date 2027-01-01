import pytest

from helpers import post_item, update_user
from test_rentals import accept, clock, rental  # noqa: F401  (fixtures)


@pytest.fixture
def chat(app, client, signup, monkeypatch):
    from types import SimpleNamespace
    from src.routes import messages
    emails = []
    monkeypatch.setattr(messages, 'send_new_message_notification_email', lambda m, s, r, e: emails.append(r.email))
    owner, ana, ben = signup('owner'), signup('ana'), signup('ben')
    item = post_item(client, owner)
    url = f'/api/equipment/{item}/messages'

    def send(who, text, partner=None):
        r = client.post(url, headers=who.headers, json={'message': text, 'partner_id': partner and partner.id})
        return r.status_code, r.get_json()

    def read(who, partner=None, **params):
        if partner:
            params['partner_id'] = partner.id
        return client.get(url, headers=who.headers, query_string=params).get_json()

    def get(who, path):
        return client.get(f'/api/messages{path}', headers=who.headers).get_json()
    return SimpleNamespace(owner=owner, ana=ana, ben=ben, item=item, send=send, read=read, emails=emails,
                           inbox=lambda who: get(who, ''), unread=lambda who: get(who, '/unread-count')['unread_count'])


def texts(messages):
    return [m['message'] for m in messages]


def test_owner_talks_to_each_renter_separately(chat):
    assert chat.send(chat.ana, 'Hi, is it clean?')[0] == 201
    assert chat.send(chat.ben, 'Free in May?')[0] == 201
    assert [(c['partner_name'], c['unread_count']) for c in chat.inbox(chat.owner)] == [('ben T.', 1), ('ana T.', 1)]
    assert texts(chat.read(chat.owner, chat.ana)) == ['Hi, is it clean?']
    assert chat.unread(chat.owner) == 1  # reading Ana's leaves Ben's unread
    assert chat.send(chat.owner, 'Yes', chat.ana)[0] == 201
    assert texts(chat.read(chat.ana)) == ['Hi, is it clean?', 'Yes']
    assert texts(chat.read(chat.ben)) == ['Free in May?']
    assert chat.inbox(chat.ana)[0]['last_message'] == 'Yes'


def test_owner_cannot_message_strangers(chat):
    for partner in (None, chat.ana, chat.owner):
        assert chat.send(chat.owner, 'Rent my tent', partner)[0] == 400
        assert 'error' in chat.read(chat.owner, partner)


def test_bad_messages_are_refused(chat):
    for text in ('', '   ', None, 5, 'x' * 2001):
        assert chat.send(chat.ana, text)[0] == 400


def test_one_email_until_the_person_reads(chat):
    chat.send(chat.ana, 'One')
    chat.send(chat.ana, 'Two')
    assert chat.emails == [chat.owner.email]
    chat.read(chat.owner, chat.ana)
    chat.send(chat.ana, 'Three')
    assert len(chat.emails) == 2


def test_long_conversations_load_in_pages(chat):
    for number in range(103):
        chat.send(chat.ana, f'm{number}')
    newest = chat.read(chat.ana)
    assert (len(newest), newest[0]['message'], newest[-1]['message']) == (100, 'm3', 'm102')
    assert texts(chat.read(chat.ana, before=newest[0]['id'])) == ['m0', 'm1', 'm2']
    assert texts(chat.read(chat.ana, after=newest[-2]['id'])) == ['m102']


@pytest.mark.parametrize('text, hidden', [
    ('Call 541-555-0101', True), ('(541) 555 0101', True), ('+1 541.555.0101', True), ('ana @ mail.example.com', True),
    ('2027-01-06 to 2027-01-08 for $120?', False), ('It is 1000Wh, 2000W', False)])
def test_contact_details_are_hidden_before_payment(chat, text, hidden):
    chat.send(chat.ana, text)
    assert ('[hidden' in chat.read(chat.ana)[0]['message']) is hidden


def test_contact_details_are_allowed_after_payment(rental):  # noqa: F811
    url = f'/api/equipment/{rental.item}/messages'
    accept(rental)
    code, body = rental.call(rental.owner, 'POST', url, message='Call 541-555-0101', partner_id=rental.renter.id)
    assert (code, body['data']['message']) == (201, 'Call 541-555-0101')


def test_ban_ends_the_session(app, client, chat):
    update_user(app, chat.ana.id, is_banned=True)
    assert chat.send(chat.ana, 'Hi')[0] == 401


def test_listing_with_messages_can_be_deleted(client, chat):
    chat.send(chat.ana, 'Hi')
    assert client.delete(f'/api/equipment/{chat.item}', headers=chat.owner.headers).status_code == 200
    assert [c['last_message'] for c in chat.inbox(chat.ana)] == ['Hi']  # people keep their history
    assert chat.send(chat.ana, 'Still there?')[0] == 400
    assert client.delete('/api/auth/delete-account', headers=chat.ana.headers).status_code == 200


def test_messages_are_limited_per_person(chat):
    from src.main import limiter
    limiter.enabled = True
    try:
        assert [chat.send(chat.ana, 'x')[0] for _ in range(31)].count(429) == 1
        assert chat.send(chat.ben, 'x')[0] == 201
    finally:
        limiter.enabled = False
