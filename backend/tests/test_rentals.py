"""A whole rental with a stand-in for Stripe that remembers the money it was asked to move"""
import io
import os
from datetime import date, datetime, timedelta
from types import SimpleNamespace

import pytest

from helpers import post_item, update_user


class FakeStripe:
    def __init__(self, monkeypatch):
        import stripe
        self.error = stripe.StripeError
        self.intents, self.refunds, self.transfers, self.keys = {}, [], [], {}
        self.fail_transfer = self.decline = False
        for name in ('create', 'retrieve', 'cancel', 'capture', 'confirm'):
            monkeypatch.setattr(stripe.PaymentIntent, name, getattr(self, name))
        self.funding = 'credit'
        monkeypatch.setattr(stripe.PaymentMethod, 'retrieve', lambda id: SimpleNamespace(card=SimpleNamespace(funding=self.funding)))
        monkeypatch.setattr(stripe.Customer, 'create', lambda **kw: SimpleNamespace(id='cus_1'))
        monkeypatch.setattr(stripe.Refund, 'create', self.refund)
        monkeypatch.setattr(stripe.Transfer, 'create', self.transfer)

    def once(self, key, make):
        """Stripe answers a repeated idempotency key with the first result"""
        if key not in self.keys:
            self.keys[key] = make()
        return self.keys[key]

    def create(self, idempotency_key=None, **kw):
        def make():
            new = f'pi_{os.urandom(6).hex()}'
            self.intents[new] = SimpleNamespace(
                id=new, client_secret='secret', status='requires_payment_method', amount=kw['amount'],
                latest_charge='ch_' + new, payment_method=kw.get('payment_method'), options=kw)
            return self.intents[new]
        return self.once(idempotency_key or os.urandom(6).hex(), make)

    def retrieve(self, intent_id):
        return self.intents[intent_id]

    def cancel(self, intent_id):
        assert self.intents[intent_id].status != 'succeeded'
        self.intents[intent_id].status = 'canceled'

    def capture(self, intent_id, **kw):
        assert self.intents[intent_id].status == 'requires_capture'
        self.intents[intent_id].status = 'succeeded'
        return self.intents[intent_id]

    def confirm(self, intent_id, **kw):
        assert kw['off_session'] is True
        if self.decline:
            raise self.error('Your card was declined.')
        self.intents[intent_id].status = 'succeeded'
        return self.intents[intent_id]

    def refund(self, idempotency_key, **kw):
        return self.once(idempotency_key, lambda: self.refunds.append(kw['amount']) or SimpleNamespace(id='re_1'))

    def transfer(self, idempotency_key, **kw):
        if self.fail_transfer:
            raise self.error('temporarily unavailable')
        assert kw['source_transaction'].startswith('ch_') and kw['destination'] == 'acct_test'
        return self.once(idempotency_key, lambda: self.transfers.append(kw['amount']) or SimpleNamespace(id='tr_1'))


@pytest.fixture
def clock(monkeypatch):
    """Lets a test choose the site's date"""
    now = SimpleNamespace(day=date(2099, 2, 1))
    import wsgi  # noqa: F401  (puts src on the path)
    import run_daily_jobs
    from src import rental_payments
    from src.models import booking
    from src.routes import bookings
    for module in (rental_payments, booking, bookings, run_daily_jobs):
        monkeypatch.setattr(module, 'today', lambda: now.day)
    return now


@pytest.fixture
def rental(app, clock, client, signup, monkeypatch, tmp_path):
    """$80 for two days from March 1, with a $50 deposit"""
    from src.routes import bookings
    from src.models.agreement import Agreement
    from src.models.booking import Booking
    from src.models.user import db
    with app.app_context():
        # The daily job looks at every booking, so leave none from other tests
        for booking in Booking.query:
            for review in booking.review:
                db.session.delete(review)
            Agreement.query.filter_by(booking_id=booking.id).delete()
            db.session.delete(booking)
        db.session.commit()
    emails = []
    monkeypatch.setattr(bookings, 'send_booking_email', lambda booking, event: emails.append(event))
    fake = FakeStripe(monkeypatch)
    monkeypatch.setattr('src.photos.FOLDER', str(tmp_path))
    owner, renter, admin = signup('owner'), signup('renter'), signup('admin')
    update_user(app, owner.id, stripe_account_id='acct_test', stripe_onboarding_complete=True)
    update_user(app, admin.id, is_admin=True)
    item = post_item(client, owner)

    def call(who, method, url, **body):
        r = client.open(url, method=method, headers=who.headers, json=body or None)
        return r.status_code, r.get_json()

    assert call(owner, 'PUT', f'/api/equipment/{item}', security_deposit=50, location='Bend, OR',
                pickup_address='12 River Road')[0] == 200

    def request(who=renter):
        code, body = call(who, 'POST', '/api/bookings', equipment_id=item, start_date='2099-03-01', end_date='2099-03-03')
        assert code == 201, body
        return body['booking']['id']

    first = request()
    r = SimpleNamespace(stripe=fake, clock=clock, client=client, emails=emails, app=app, owner=owner, renter=renter, admin=admin,
                        item=item, id=first, call=call, request=request)
    r.pay = lambda who=renter, id=first: call(who, 'POST', f'/api/bookings/{id}/payment')
    r.get = lambda who=renter, id=first: call(who, 'GET', f'/api/bookings/{id}')[1]
    r.set = lambda who, status, id=first: call(who, 'PUT', f'/api/bookings/{id}/status', status=status)
    return r


def intent_of(rental, booking_id):
    from src.models.booking import Booking
    from src.models.user import db
    with rental.app.app_context():
        return rental.stripe.intents[db.session.get(Booking, booking_id).payment_intent_id]


def hold(rental, who=None, booking_id=None):
    who, booking_id = who or rental.renter, booking_id or rental.id
    assert rental.pay(who, booking_id)[0] == 200
    intent_of(rental, booking_id).status = 'requires_capture'
    code, body = rental.pay(who, booking_id)
    assert (code, body['booking']['status']) == (200, 'pending')


def add_photos(rental, who, stage, count=1, id=None):
    files = [(io.BytesIO(b'\xff\xd8\xff photo'), 'p.jpg') for _ in range(count)]
    r = rental.client.post(f'/api/bookings/{id or rental.id}/photos', headers=who.headers, data={'stage': stage, 'files': files})
    return r.status_code, r.get_json()


def pick_up(rental):
    assert add_photos(rental, rental.owner, 'pickup')[0] == 201
    return rental.set(rental.owner, 'active')


def answer(rental, kind):
    assert rental.call(rental.renter, 'POST', f'/api/bookings/{rental.id}/answer', kind=kind, note='It was not me')[0] == 200


def accept(rental):
    hold(rental)
    assert rental.set(rental.owner, 'confirmed')[0] == 200


def run_jobs(rental):
    import run_daily_jobs
    run_daily_jobs.is_daytime = lambda: True  # whatever the time is now
    with rental.app.app_context():
        return run_daily_jobs.run()


def backdate(rental, **values):
    from src.models.booking import Booking
    from src.models.user import db
    with rental.app.app_context():
        db.session.query(Booking).filter_by(id=rental.id).update(values)
        db.session.commit()


def test_price_and_fee_are_shown_before_booking(client, clock, rental):
    r = client.get(f'/api/equipment/{rental.item}/estimate?start_date=2099-04-01&end_date=2099-04-03').get_json()
    assert (r['total_cost'], r['fee_percent'], r['owner_payout'], r['deposit_amount']) == (80, 8, 73.6, 50)
    assert client.get('/api/rental-fee').get_json() == {'fee_percent': 8, 'fee_minimum': 5, 'boosts_on': False}


def test_card_is_held_then_charged_when_the_owner_accepts(rental):
    assert rental.set(rental.owner, 'confirmed')[0] == 400  # no card yet
    first, again = rental.pay()[1], rental.pay()[1]
    assert first['client_secret'] and len(rental.stripe.intents) == 1
    intent = intent_of(rental, rental.id)
    assert intent.amount == 8000  # the deposit isn't charged
    assert intent.options['capture_method'] == 'manual' and intent.options['setup_future_usage'] == 'off_session'
    assert again['booking']['status'] == 'unpaid' and rental.emails == []
    hold(rental)
    assert intent.status == 'requires_capture' and rental.emails == ['requested', 'request_receipt']
    assert rental.set(rental.renter, 'confirmed')[0] == 400
    assert rental.set(rental.owner, 'confirmed')[0] == 200
    assert intent.status == 'succeeded' and rental.get()['paid'] is True


def test_prepaid_cards_are_refused_and_another_card_works(rental):
    rental.pay()
    intent_of(rental, rental.id).status = 'requires_capture'
    intent_of(rental, rental.id).payment_method = 'pm_1'
    rental.stripe.funding = 'prepaid'
    assert rental.pay()[0] == 402
    assert [i.status for i in rental.stripe.intents.values()] == ['canceled'] and rental.get()['status'] == 'unpaid'
    rental.stripe.funding = 'debit'
    hold(rental)
    assert rental.get()['status'] == 'pending' and len(rental.stripe.intents) == 2


def test_expensive_gear_needs_an_identity_check(rental):
    def ask():
        return rental.call(rental.renter, 'POST', '/api/bookings', equipment_id=rental.item, start_date='2099-04-01', end_date='2099-04-02')[0]
    for limit, code in ((500, 201), (501, 403)):
        assert rental.call(rental.owner, 'PUT', f'/api/equipment/{rental.item}', security_deposit=limit)[0] == 200
        assert ask() == code
    update_user(rental.app, rental.renter.id, is_identity_verified=True)
    assert ask() == 201


def test_owner_sees_how_many_requests_need_an_answer(rental):
    def waiting(who):
        return rental.call(who, 'GET', '/api/messages/unread-count')[1]['request_count']
    assert waiting(rental.owner) == 0  # no card yet
    hold(rental)
    assert (waiting(rental.owner), waiting(rental.renter)) == (1, 0)
    assert rental.set(rental.owner, 'confirmed')[0] == 200
    assert waiting(rental.owner) == 0


def test_contact_details_and_address_are_shared_only_after_payment(client, rental):
    hold(rental)
    for who in (rental.owner, rental.renter):
        booking = rental.get(who)
        assert 'email' not in booking['owner'] and 'email' not in booking['renter']
        assert booking['pickup_address'] is None and 'River Road' not in str(booking)
    assert 'example.test' not in str(rental.call(rental.owner, 'GET', '/api/dashboard/equipment-bookings')[1])
    assert rental.set(rental.owner, 'confirmed')[0] == 200
    assert 'email' not in rental.get()['owner'] and 'email' not in rental.get(rental.owner)['renter']  # only admins see it
    assert rental.get()['pickup_address'] == '12 River Road'
    public = client.get(f'/api/equipment/{rental.item}').get_json()
    assert public['owner']['name'] == 'owner T.' and 'River Road' not in str(public)
    assert 'River Road' not in str(client.get('/api/equipment').get_json())
    assert rental.call(rental.owner, 'PUT', f'/api/equipment/{rental.item}', location='12 River Road, Bend')[0] == 400


def test_owner_chooses_whether_renters_see_their_phone_number(rental):
    from src.utils.email_notifications import booking_email_details
    from src.models.booking import Booking
    from src.models.user import db

    def emailed():
        with rental.app.app_context():
            return dict(booking_email_details(db.session.get(Booking, rental.id), 'confirmed', 'renter')).get('Phone')
    for who, phone in ((rental.owner, '555-0101'), (rental.renter, '555-0202')):
        assert rental.call(who, 'PUT', '/api/auth/profile', phone=phone)[0] == 200
    accept(rental)
    assert (rental.get()['owner']['phone'], emailed()) == (None, None)
    assert rental.get(rental.owner)['renter']['phone'] == '555-0202'
    assert rental.call(rental.owner, 'PUT', '/api/auth/profile', share_phone=True)[1]['user']['share_phone'] is True
    assert (rental.get()['owner']['phone'], emailed()) == ('555-0101', '555-0101')
    assert rental.call(rental.owner, 'PUT', '/api/auth/profile', phone='5' * 21)[0] == 400


def test_only_one_request_can_be_accepted_for_the_same_dates(rental, signup):
    other = signup('other')
    second = rental.request(other)
    hold(rental, other, second)
    accept(rental)
    assert rental.set(rental.owner, 'confirmed', second)[0] == 409
    assert rental.set(rental.owner, 'declined', second)[0] == 200
    assert intent_of(rental, second).status == 'canceled'


def test_owner_is_paid_once_the_day_after_the_return_date(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 3)
    assert run_jobs(rental) == 0 and rental.stripe.transfers == []
    rental.clock.day = date(2099, 3, 4)
    rental.stripe.fail_transfer = True
    assert run_jobs(rental) == 1 and rental.get()['owner_paid'] is False
    rental.stripe.fail_transfer = False
    assert run_jobs(rental) == 0 and run_jobs(rental) == 0
    assert rental.stripe.transfers == [7360]
    assert rental.set(rental.owner, 'cancelled')[0] == 409  # too late to take the money back
    assert rental.get()['status'] == 'confirmed'


def test_an_early_return_pays_sooner_only_if_both_sides_confirm(rental):
    accept(rental)
    url = f'/api/bookings/{rental.id}/returned'
    assert rental.call(rental.renter, 'POST', url)[0] == 400  # never picked up
    rental.clock.day = date(2099, 3, 1)
    assert pick_up(rental)[0] == 200 and rental.set(rental.owner, 'completed')[0] == 200
    assert (rental.get()['owner_returned_on'], rental.get()['payout_date']) == ('2099-03-01', '2099-03-04')
    assert rental.call(rental.renter, 'GET', f'/api/users/{rental.owner.id}')[1]['rentals_completed'] == 1
    assert rental.call(rental.owner, 'POST', url)[0] == 404
    assert rental.call(rental.renter, 'POST', url)[0] == 200
    assert rental.call(rental.renter, 'POST', url)[0] == 400  # only once
    assert (rental.get()['renter_returned_on'], rental.get()['payout_date']) == ('2099-03-01', '2099-03-02')
    assert run_jobs(rental) == 0 and rental.stripe.transfers == []
    rental.clock.day = date(2099, 3, 2)
    assert run_jobs(rental) == 0 and rental.stripe.transfers == [7360]


def test_a_late_return_does_not_hold_up_the_payout(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 1)
    assert pick_up(rental)[0] == 200
    rental.clock.day = date(2099, 3, 4)
    assert run_jobs(rental) == 0 and rental.stripe.transfers == [7360]


@pytest.mark.parametrize('amount, minimum, fee', [(25, 5, 5), (50, 5, 5), (75, 5, 6), (500, 5, 40), (4, 5, 4), (0, 5, 0), (50, 0, 4)])
def test_service_fee(amount, minimum, fee):
    from src.rental_payments import fee_for, payout_after_fee
    assert (fee_for(amount, 8, minimum), payout_after_fee(amount, 8, minimum)) == (fee, amount - fee)


def test_prices_must_be_above_the_smallest_fee(rental):
    for price in (5, 'x', None, 'nan'):
        assert rental.call(rental.owner, 'PUT', f'/api/equipment/{rental.item}', daily_price=price)[0] == 400
    assert rental.call(rental.owner, 'PUT', f'/api/equipment/{rental.item}', daily_price=40, weekly_price='')[0] == 200


@pytest.mark.parametrize('day, refunds, payout', [
    (date(2099, 2, 27), [8000], []), (date(2099, 2, 28), [4000], [3500]), (date(2099, 3, 1), [], [7360])])
def test_renter_cancellation_rules(rental, day, refunds, payout):
    accept(rental)
    rental.clock.day = day
    assert rental.get()['refund_if_cancelled'] == sum(refunds) / 100
    assert rental.set(rental.renter, 'cancelled')[0] == 200
    assert rental.emails[-2:] == ['cancelled_by_renter', 'cancelled_receipt']
    rental.clock.day = date(2099, 3, 2)
    assert run_jobs(rental) == 0
    assert (rental.stripe.refunds, rental.stripe.transfers) == (refunds, payout)
    assert 'email' not in rental.get()['owner']


def test_owner_cancellation_refunds_everything(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 1)
    assert rental.set(rental.owner, 'cancelled')[0] == 200
    assert rental.stripe.refunds == [8000]


def test_renter_cannot_cancel_after_the_rental_started(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 2)
    assert rental.set(rental.renter, 'cancelled')[0] == 409


def test_cancelling_a_request_releases_the_card(rental):
    hold(rental)
    assert rental.set(rental.renter, 'cancelled')[0] == 200
    assert intent_of(rental, rental.id).status == 'canceled'
    assert rental.emails[-2:] == ['cancelled_by_renter', 'request_cancelled']
    assert rental.pay()[0] == 409


def test_old_requests_expire(rental):
    hold(rental)
    assert run_jobs(rental) == 0 and rental.get()['status'] == 'pending'
    backdate(rental, held_at=datetime.utcnow() - timedelta(hours=25))
    assert run_jobs(rental) == 0 and rental.get()['status'] == 'expired'
    assert intent_of(rental, rental.id).status == 'canceled'


def test_daily_job_picks_up_interrupted_steps(rental):
    rental.pay()
    intent = intent_of(rental, rental.id)
    intent.status = 'requires_capture'  # the browser closed here
    assert run_jobs(rental) == 0 and rental.get()['status'] == 'pending'
    intent.status = 'succeeded'  # the server stopped here
    assert run_jobs(rental) == 0 and rental.get()['status'] == 'confirmed'


def test_people_are_reminded_once_before_pickup_and_return(rental, monkeypatch):
    import run_daily_jobs
    sent, working = [], [False]
    monkeypatch.setattr(run_daily_jobs, 'send_booking_email', lambda booking, event: sent.append(event) or working[0])

    def reminders(day):
        sent.clear()
        rental.clock.day = date(2099, *day)
        failures = run_jobs(rental)
        return [event for event in sent if '_soon_' in event], failures
    hold(rental)
    assert reminders((2, 28)) == ([], 0)  # not accepted yet
    assert rental.set(rental.owner, 'confirmed')[0] == 200
    pickup, back = (['%s_soon_owner' % kind, '%s_soon_renter' % kind] for kind in ('pickup', 'return'))
    assert reminders((2, 27)) == ([], 0)
    assert reminders((2, 28)) == (pickup, 1)  # email is down
    working[0] = True
    assert reminders((2, 28)) == (pickup, 0)
    assert reminders((2, 28)) == ([], 0) and reminders((3, 1)) == ([], 0)
    assert pick_up(rental)[0] == 200
    assert reminders((3, 2)) == (back, 0) and reminders((3, 3)) == ([], 0)
    rental.clock.day = date(2099, 3, 4)
    run_jobs(rental)
    assert sent.count('overdue_owner') == sent.count('overdue_renter') == 1
    run_jobs(rental)
    assert sent.count('overdue_renter') == 1


def test_cancelled_bookings_get_no_reminder(rental):
    accept(rental)
    assert rental.set(rental.owner, 'cancelled')[0] == 200
    rental.emails.clear()
    rental.clock.day = date(2099, 2, 28)
    import run_daily_jobs
    from src.models.booking import Booking
    from src.models.user import db
    with rental.app.app_context():
        assert run_daily_jobs.reminder_due(db.session.get(Booking, rental.id)) is None


def test_starting_over_replaces_an_unfinished_checkout(rental):
    rental.pay()
    second = rental.request()
    assert intent_of(rental, rental.id).status == 'canceled'
    assert rental.get()['status'] == 'cancelled' and rental.get(id=second)['status'] == 'unpaid'


def test_reported_problem_holds_the_payout(rental):
    accept(rental)
    url = f'/api/bookings/{rental.id}/problem'
    assert rental.call(rental.renter, 'POST', url, note='Torn')[0] == 400  # not picked up yet
    rental.clock.day = date(2099, 3, 1)
    assert rental.call(rental.owner, 'POST', url, note='Torn')[0] == 404
    assert rental.call(rental.renter, 'POST', url, note='Torn')[0] == 200
    rental.clock.day = date(2099, 3, 5)
    assert run_jobs(rental) == 0 and rental.stripe.transfers == []
    decide = f'/api/admin/bookings/{rental.id}/problem'
    assert rental.call(rental.renter, 'POST', decide, refund_amount=80)[0] == 403
    for bad in (81, -1, 'nan'):
        assert rental.call(rental.admin, 'POST', decide, refund_amount=bad)[0] in (400, 409)
    assert rental.call(rental.admin, 'POST', decide, refund_amount=30)[0] == 200
    assert run_jobs(rental) == 0
    assert (rental.stripe.refunds, rental.stripe.transfers) == ([3000], [4500])  # the $5 minimum


def test_damage_is_charged_only_after_an_admin_approves(rental):
    accept(rental)
    intent_of(rental, rental.id).payment_method = 'pm_1'
    url, decide = f'/api/bookings/{rental.id}/damage', f'/api/admin/bookings/{rental.id}/damage'
    assert rental.call(rental.owner, 'POST', url, note='Bent', amount=20)[0] == 400  # not picked up
    rental.clock.day = date(2099, 3, 1)
    assert pick_up(rental)[0] == 200
    assert rental.call(rental.owner, 'POST', url, note='Bent', amount=20)[0] == 400  # no photos of it
    assert add_photos(rental, rental.owner, 'return')[0] == 201
    for bad in (0, 51, 'nan', None):
        assert rental.call(rental.owner, 'POST', url, note='Bent', amount=bad)[0] == 400
    assert rental.call(rental.owner, 'POST', url, note='Bent', amount=20)[0] == 200
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 400  # the renter may answer first
    assert rental.call(rental.owner, 'POST', f'/api/bookings/{rental.id}/answer', kind='damage', note='x')[0] == 404
    answer(rental, 'damage')
    assert rental.call(rental.renter, 'POST', f'/api/bookings/{rental.id}/answer', kind='damage', note='More')[0] == 400
    assert len(rental.stripe.intents) == 1
    assert rental.call(rental.owner, 'POST', decide, approve=True)[0] == 403
    rental.stripe.decline = True
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 409
    rental.stripe.decline, rental.stripe.fail_transfer = False, True
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 409
    rental.stripe.fail_transfer = False
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 200
    assert sorted(i.amount for i in rental.stripe.intents.values()) == [2000, 8000]
    assert rental.stripe.transfers == [2000]


def test_late_fee_is_charged_only_after_an_admin_approves(rental):
    assert rental.get()['late_daily_fee'] == 60  # one and a half times $40
    accept(rental)
    intent_of(rental, rental.id).payment_method = 'pm_1'
    url, decide = f'/api/bookings/{rental.id}/late', f'/api/admin/bookings/{rental.id}/late'
    rental.clock.day = date(2099, 3, 5)  # due back March 3
    assert rental.call(rental.owner, 'POST', url, returned_on='2099-03-05')[0] == 400  # never picked up
    pick_up(rental)
    assert rental.get()['can_report_late'] is True
    for bad in ('2099-03-03', '2099-03-06', 'soon', None):
        assert rental.call(rental.owner, 'POST', url, returned_on=bad, note='x')[0] == 400
    assert rental.call(rental.renter, 'POST', url, returned_on='2099-03-05')[0] == 404
    code, body = rental.call(rental.owner, 'POST', url, returned_on='2099-03-05')
    assert (code, body['booking']['late_days'], body['booking']['late_amount']) == (200, 2, 120)
    assert rental.call(rental.owner, 'POST', url, returned_on='2099-03-05')[0] == 400
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 400
    backdate(rental, late_reported_at=datetime.utcnow() - timedelta(days=2))  # no answer in two days
    assert len(rental.stripe.intents) == 1 and rental.call(rental.owner, 'POST', decide, approve=True)[0] == 403
    assert rental.call(rental.admin, 'POST', decide, approve=True)[0] == 200
    assert sorted(i.amount for i in rental.stripe.intents.values()) == [8000, 12000]
    assert rental.stripe.transfers == [11040]  # minus 8%


def test_gear_that_never_comes_back_is_capped_at_three_days(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 1)
    pick_up(rental)
    url = f'/api/bookings/{rental.id}/late'
    rental.clock.day = date(2099, 3, 5)
    assert rental.call(rental.owner, 'POST', url, note='No answer')[0] == 400  # two days
    rental.clock.day = date(2099, 3, 12)
    booking = rental.call(rental.owner, 'POST', url, note='No answer')[1]['booking']
    assert booking['is_missing']
    assert (booking['late_days'], booking['late_amount']) == (3, 180)
    assert rental.call(rental.admin, 'POST', f'/api/admin/bookings/{rental.id}/late', approve=False)[0] == 200
    assert rental.get()['late_status'] == 'rejected' and rental.stripe.transfers == []
    assert rental.call(rental.owner, 'POST', f'/api/bookings/{rental.id}/damage', note='Gone', amount=50)[0] == 200


def test_an_owner_can_agree_to_a_later_return(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 1)
    pick_up(rental)
    url, late = f'/api/bookings/{rental.id}/extend', f'/api/bookings/{rental.id}/late'
    rental.clock.day = date(2099, 3, 4)
    for bad in ('2099-03-03', 'soon', None, '2199-01-01'):
        assert rental.call(rental.owner, 'POST', url, return_date=bad)[0] == 400
    assert rental.call(rental.renter, 'POST', url, return_date='2099-03-06')[0] == 404
    assert rental.call(rental.owner, 'POST', url, return_date='2099-03-06')[1]['booking']['due_back'] == '2099-03-06'
    assert rental.call(rental.owner, 'POST', late, returned_on='2099-03-04')[0] == 400
    dates = rental.call(rental.renter, 'GET', f"/api/equipment/{rental.get()['equipment_id']}/blocked-dates")[1]['blocked_dates']
    assert '2099-03-06' in dates and '2099-03-07' not in dates
    rental.clock.day = date(2099, 3, 7)
    assert rental.call(rental.owner, 'POST', late, returned_on='2099-03-07')[1]['booking']['late_days'] == 1
    assert rental.call(rental.owner, 'POST', url, return_date='2099-03-09')[0] == 400


def test_bookings_from_before_late_fees_have_none(rental):
    accept(rental)
    rental.clock.day = date(2099, 3, 1)
    pick_up(rental)
    backdate(rental, late_daily_fee=None)
    rental.clock.day = date(2099, 3, 5)
    assert rental.call(rental.owner, 'POST', f'/api/bookings/{rental.id}/late', returned_on='2099-03-05')[0] == 400


def test_condition_photos_are_needed_and_locked(rental):
    accept(rental)
    assert add_photos(rental, rental.owner, 'pickup')[0] == 400  # too early
    rental.clock.day = date(2099, 2, 28)
    assert rental.get()['renter_photo_stage'] == 'pickup'
    assert rental.set(rental.owner, 'active')[0] == 400
    assert add_photos(rental, rental.renter, 'pickup')[0] == 201
    assert rental.set(rental.owner, 'active')[0] == 400  # the owner's own are needed
    assert add_photos(rental, rental.admin, 'pickup')[0] == 404 and add_photos(rental, rental.owner, 'return')[0] == 400
    assert add_photos(rental, rental.owner, 'pickup', 2)[0] == 201 and add_photos(rental, rental.owner, 'pickup', 9)[0] == 400
    assert rental.set(rental.owner, 'active')[0] == 200
    assert add_photos(rental, rental.owner, 'pickup')[0] == 400 and add_photos(rental, rental.renter, 'pickup')[0] == 201
    photos = rental.get()['condition_photos']
    assert [(p['by'], p['stage']) for p in photos] == [('renter', 'pickup'), ('owner', 'pickup'), ('owner', 'pickup'), ('renter', 'pickup')]

    # Using one somewhere else and dropping it there does not delete it
    for url in (photos[1]['url'], ''):
        assert rental.call(rental.owner, 'PUT', '/api/auth/profile', profile_image_url=url)[0] == 200
    assert rental.client.get(photos[1]['url']).data == b'\xff\xd8\xff photo'


def test_reviews_need_a_paid_finished_rental(rental):
    url = f'/api/bookings/{rental.id}/review'
    review = {'equipment_rating': 5, 'owner_rating': 5}
    backdate(rental, status='completed')  # finished, but never paid on the site
    assert rental.call(rental.renter, 'POST', url, **review)[0] == 400
    backdate(rental, status='unpaid')
    accept(rental)
    assert rental.call(rental.renter, 'POST', url, **review)[0] == 400
    rental.clock.day = date(2099, 3, 3)  # over, even if the owner never marks it returned
    assert rental.call(rental.renter, 'POST', url, **review)[0] == 201
    assert rental.call(rental.renter, 'POST', url, **review)[0] == 400


def test_owner_reviews_the_renter_and_other_owners_see_it(rental, signup):
    url = f'/api/bookings/{rental.id}/renter-review'
    accept(rental)
    assert rental.call(rental.owner, 'POST', url, rating=5)[0] == 400  # not over yet
    rental.clock.day = date(2099, 3, 3)
    assert rental.get(rental.owner)['can_review_renter'] is True
    assert rental.call(rental.renter, 'POST', url, rating=5)[0] == 404
    assert rental.call(rental.owner, 'POST', url, rating=6)[0] == 400
    assert rental.call(rental.owner, 'POST', url, rating=4, text=' Kind and on time ')[0] == 201
    assert rental.call(rental.owner, 'POST', url, rating=5)[0] == 400
    booking = rental.get()  # the renter sees it too
    assert (booking['renter_review']['rating'], booking['renter_review']['text']) == (4, 'Kind and on time')
    assert booking['can_review_renter'] is False and booking['can_review'] is True
    assert (booking['renter']['rating'], booking['renter']['review_count']) == (4, 1)
    read = f'/api/bookings/{rental.id}/renter-reviews'
    assert [r['text'] for r in rental.call(rental.owner, 'GET', read)[1]] == ['Kind and on time']
    for who in (rental.renter, signup('stranger')):
        assert rental.call(who, 'GET', read)[0] == 404


def test_open_bookings_block_deletion(rental):
    accept(rental)
    assert rental.call(rental.owner, 'DELETE', f'/api/equipment/{rental.item}')[0] == 409
    assert rental.call(rental.renter, 'DELETE', '/api/auth/delete-account')[0] == 409
    assert rental.call(rental.admin, 'DELETE', f'/api/admin/users/{rental.owner.id}')[0] == 409


def test_owner_needs_a_bank_account_before_bookings(client, clock, signup):
    owner, renter = signup('owner'), signup('renter')
    dates = {'equipment_id': post_item(client, owner), 'start_date': '2099-03-01', 'end_date': '2099-03-03'}
    for who in (owner, renter):
        assert client.post('/api/bookings', json=dates, headers=who.headers).status_code == 400


def test_fee_change_does_not_touch_existing_bookings(rental, monkeypatch):
    from src import rental_payments
    monkeypatch.setattr(rental_payments, 'RENTAL_FEE_PERCENT', 20)
    accept(rental)
    assert rental.get()['owner_payout'] == 73.6


def test_booking_emails_show_money_and_escape_text(app, rental, monkeypatch):
    from src.models.booking import Booking
    from src.models.user import db
    from src.utils import email_notifications as mail
    sent = {}
    monkeypatch.setattr(mail, 'send_email', lambda to, subject, html, text: sent.update({event: (to, html)}) or True)
    accept(rental)
    with app.app_context():
        booking = db.session.get(Booking, rental.id)
        booking.damage_amount, booking.damage_note, booking.problem_note = 20, '<b>bent</b>', 'torn'
        booking.late_note, booking.late_days, booking.late_amount = 'It came back late', 2, 120
        for event in mail.BOOKING_EMAILS:
            assert mail.send_booking_email(booking, event) is True
    assert '$73.60' in sent['requested'][1] and rental.renter.email not in sent['requested'][1]
    assert not any(rental.owner.email in html for to, html in sent.values()) and '12 River Road' in sent['confirmed'][1]
    assert not any(rental.renter.email in html for to, html in sent.values()) and 'River Road' not in sent['pickup_soon_owner'][1]
    assert '12 River Road' in sent['pickup_soon_renter'][1]
    assert '$120.00' in sent['late_charged'][1] and '$110.40' in sent['late_charged_owner'][1] and '$60.00' in sent['overdue_renter'][1]
    assert '<b>bent' not in sent['damage_reported'][1]
