"""Listing pages: what visitors see, and which days can be booked"""
from datetime import date, datetime

import pytest

from helpers import post_item, update_user


@pytest.fixture
def listing(app, client, signup):
    owner = signup('owner')
    update_user(app, owner.id, stripe_account_id='acct_test', stripe_onboarding_complete=True,
                bio='Paddler. Call 541-555-0101')
    return owner, post_item(client, owner)


def block(client, person, item, start, end, blocked=True):
    return client.put(f'/api/equipment/{item}/blocked-dates', headers=person.headers,
                      json={'start_date': start, 'end_date': end, 'blocked': blocked})


def test_listing_page(client, listing):
    owner, item = listing
    page = client.get(f'/api/equipment/{item}').get_json()
    assert page['can_book'] and page['owner']['name'] == 'owner T.'
    assert page['owner']['review_count'] == 0 and page['owner']['trust_level']
    assert '0101' not in page['owner']['bio']


def test_owner_blocks_days(client, signup, listing):
    owner, item = listing
    renter = signup('renter')
    dates = f'/api/equipment/{item}/blocked-dates'
    days = ['2099-03-01', '2099-03-02', '2099-03-03']
    
    assert block(client, renter, item, days[0], days[2]).status_code == 404
    assert block(client, owner, item, days[0], days[2]).get_json()['blocked_by_owner'] == days
    assert block(client, owner, item, days[1], days[2]).get_json()['blocked_by_owner'] == days  # again does no harm
    assert client.get(dates).get_json() == {'blocked_dates': days}
    
    estimate = f'/api/equipment/{item}/estimate?start_date=2099-03-03&end_date=2099-03-05'
    request = {'equipment_id': item, 'start_date': '2099-03-03', 'end_date': '2099-03-05'}
    assert client.get(estimate).get_json()['available'] is False
    assert client.post('/api/bookings', headers=renter.headers, json=request).status_code == 400
    
    assert block(client, owner, item, days[2], days[2], blocked=False).get_json()['blocked_dates'] == days[:2]
    assert client.get(estimate).get_json()['available'] is True
    assert client.post('/api/bookings', headers=renter.headers, json=request).status_code == 201
    assert client.delete(f'/api/equipment/{item}', headers=owner.headers).status_code in (200, 409)


def test_booked_days_look_like_any_other_taken_day(app, client, signup, listing):
    owner, item = listing
    renter = signup('renter')
    from src.models.booking import Booking, db
    with app.app_context():
        db.session.add(Booking(equipment_id=item, renter_id=renter.id, start_date=date(2099, 4, 1), end_date=date(2099, 4, 3),
                               total_days=2, daily_rate=40, total_cost=80, deposit_amount=0, status='confirmed', paid_at=datetime.utcnow()))
        db.session.commit()
    seen = client.get(f'/api/equipment/{item}/blocked-dates', headers=renter.headers).get_json()
    assert seen == {'blocked_dates': ['2099-04-01', '2099-04-02', '2099-04-03']}
    with app.app_context():
        Booking.query.filter_by(equipment_id=item).delete()
        db.session.commit()


def test_rejected_listing_and_banned_owner_are_hidden(app, client, signup, listing):
    owner, item = listing
    renter = signup('renter')
    from src.models.equipment import Equipment, db
    
    def reject(status):
        with app.app_context():
            db.session.get(Equipment, item).approval_status = status
            db.session.commit()
    
    def shown():
        listed = item in [e['id'] for e in client.get('/api/equipment?limit=1000').get_json()['equipment']]
        statuses = {client.get(f'/api/equipment/{item}{path}').status_code for path in ('', '/blocked-dates')}
        assert statuses == {200 if listed else 404}
        return listed
    
    assert shown()
    reject('rejected')
    assert not shown()
    assert client.get(f'/api/equipment/{item}', headers=owner.headers).status_code == 200
    assert client.post('/api/bookings', headers=renter.headers, json={
        'equipment_id': item, 'start_date': '2099-03-03', 'end_date': '2099-03-05'}).status_code == 400
    reject('approved')
    assert shown()
    update_user(app, owner.id, is_banned=True)
    assert not shown()
