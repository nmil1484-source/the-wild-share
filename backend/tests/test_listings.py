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


def test_search(app, client, listing):
    owner, _ = listing
    import os
    tag = os.urandom(4).hex()
    
    def post(name, price, location, **more):
        r = client.post('/api/equipment', headers=owner.headers, json={
            'name': name, 'description': f'{tag} 100% dry', 'category': 'water', 'daily_price': price, 'location': location, **more})
        return r.get_json()['equipment']['id']
    
    reno = post('Red Kayak', 40, 'Reno, NV')
    vegas = post('Blue Kayak', 60, 'Las Vegas, Nevada')
    chicago = post('Paddle Board', 20, 'Chicago, IL')
    
    def find(**filters):
        r = client.get('/api/equipment', query_string={'search': tag, **filters})
        assert r.status_code == 200
        return [e['id'] for e in r.get_json()['equipment']]
    
    assert find() == [chicago, vegas, reno]
    assert find(search=f'kayak {tag} RED') == [reno]
    assert find(search=f'{tag} 100%') == [chicago, vegas, reno] and find(search=f'{tag} 1_0') == []
    for place in ('NV', 'nevada'):
        assert find(location=place) == [vegas, reno]
    for place in ('Reno', 'reno nv', 'Reno, Nevada'):
        assert find(location=place) == [reno]
    assert find(location='CA') == []
    assert find(location='chicago') == [chicago]
    assert find(min_price=30, max_price=50) == [reno]
    assert find(sort_by='price_asc') == [chicago, reno, vegas]
    assert find(limit=2) == [chicago, vegas] and find(limit=2, offset=2) == [reno]
    
    dates = {'start_date': '2099-05-01', 'end_date': '2099-05-03'}
    block(client, owner, reno, '2099-05-03', '2099-05-04')
    assert find(**dates) == [chicago, vegas]
    assert client.get('/api/equipment?start_date=2099-05-01').status_code == 400
    update_user(app, owner.id, stripe_onboarding_complete=False)
    assert find(**dates) == [] and len(find()) == 3


def test_profile_shows_only_public_details(app, client, signup, listing):
    owner, item = listing
    profile = client.get(f'/api/users/{owner.id}').get_json()
    assert profile['name'] == 'owner T.' and [e['id'] for e in profile['listings']] == [item]
    assert profile['rentals_completed'] == 0
    text = str(profile)
    assert owner.email not in text and '555-0100' not in text and '541-555-0101' not in text
    assert client.get(f"/api/users/{signup('renter').id}").status_code == 404
    assert client.delete(f'/api/users/{owner.id}').status_code == 405
    update_user(app, owner.id, is_banned=True)
    assert client.get(f'/api/users/{owner.id}').status_code == 404


def test_saved_listings(client, signup, listing):
    owner, item = listing
    renter = signup('renter')
    other = post_item(client, owner)
    
    def saved(person=renter):
        return [e['id'] for e in client.get('/api/saved', headers=person.headers).get_json()]
    
    for equipment_id in (item, other, item):
        assert client.put(f'/api/saved/{equipment_id}', headers=renter.headers).status_code == 200
    assert saved() == [other, item] and saved(owner) == []
    assert client.put('/api/saved/999999', headers=renter.headers).status_code == 404
    client.delete(f'/api/saved/{other}', headers=renter.headers)
    assert saved() == [item]
    assert client.delete(f'/api/equipment/{item}', headers=owner.headers).status_code == 200
    assert saved() == []
    client.put(f'/api/saved/{other}', headers=renter.headers)
    assert client.delete('/api/auth/delete-account', headers=renter.headers).status_code == 200


def test_price_guide_needs_enough_listings(client, signup):
    owner = signup('guide')
    url = '/api/equipment/price-guide?category=guide-test'
    for price in (10, 20, 30, 40):
        client.post('/api/equipment', headers=owner.headers, json={'name': 'Tent', 'description': 'x', 'category': 'guide-test', 'daily_price': price})
    assert client.get(url).get_json() == {}
    client.post('/api/equipment', headers=owner.headers, json={'name': 'Tent', 'description': 'x', 'category': 'guide-test', 'daily_price': 500})
    assert client.get(url).get_json() == {'low': 20, 'high': 40, 'count': 5}


def test_condition_and_what_is_included(client, listing):
    owner, item = listing
    url = f'/api/equipment/{item}'
    assert client.get(url).get_json()['condition'] is None
    for bad in ({'condition': 'broken'}, {'whats_included': 'x' * 1001}):
        assert client.put(url, headers=owner.headers, json=bad).status_code == 400
    assert client.put(url, headers=owner.headers, json={'condition': 'good', 'whats_included': 'Paddles\nStraps'}).status_code == 200
    shown = client.get(url).get_json()
    assert (shown['condition'], shown['whats_included']) == ('good', 'Paddles\nStraps')
