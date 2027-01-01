"""Reports, the admin tools, and closing accounts and listings"""
from datetime import date, datetime

from helpers import post_item, update_user


def admin(app, signup):
    person = signup('admin')
    update_user(app, person.id, is_admin=True)
    return person


def test_report_reaches_the_admin(app, client, signup, monkeypatch):
    from src.routes import reports
    emails = []
    monkeypatch.setattr(reports, 'send_notice', lambda *args: emails.append(args))
    owner, renter, boss = signup('owner'), signup('renter'), admin(app, signup)
    item = post_item(client, owner)
    
    def report(**body):
        return client.post('/api/reports', headers=renter.headers, json=body).status_code
    
    def mine():
        rows = client.get('/api/admin/reports', headers=boss.headers).get_json()['reports']
        return [row for row in rows if row['user']['id'] == owner.id]
    
    assert report(equipment_id=item, reason='nonsense') == 400
    assert report(equipment_id=item, reason='other') == 400
    assert report(user_id=renter.id, reason='scam') == 400
    assert report(equipment_id=999999, reason='scam') == 404
    assert report(equipment_id=item, reason='scam') == 201
    assert report(equipment_id=item, reason='unsafe', note='Cracked') == 201  # replaces the first one
    assert report(user_id=owner.id, reason='behavior') == 201
    assert len(emails) == 2
    
    first, second = mine()
    assert (first['note'], first['equipment']['id'], second['equipment']) == ('Cracked', item, None)
    assert client.get('/api/admin/reports', headers=renter.headers).status_code == 403
    assert client.post(f"/api/admin/reports/{first['id']}/close", headers=boss.headers).status_code == 200
    assert [row['id'] for row in mine()] == [second['id']]


def test_closing_an_account_keeps_the_payment_history(app, client, signup):
    owner, renter, boss = signup('owner'), signup('renter'), admin(app, signup)
    item, other = post_item(client, owner), post_item(client, owner)
    from src.models.booking import Booking
    from src.models.review import Review
    from src.models.user import db, User
    with app.app_context():
        booking = Booking(equipment_id=item, renter_id=renter.id, start_date=date(2020, 1, 1), end_date=date(2020, 1, 3),
                          total_days=2, daily_rate=40, total_cost=80, deposit_amount=0, fee_percent=8, status='completed',
                          paid_at=datetime(2020, 1, 1))
        db.session.add(booking)
        db.session.commit()
        booking_id = booking.id
        db.session.add(Review(booking_id=booking_id, equipment_id=item, reviewer_id=renter.id, reviewee_id=owner.id,
                              equipment_rating=5, owner_rating=5))
        db.session.commit()
    
    close = lambda person: client.delete('/api/auth/delete-account', headers=person.headers).status_code
    assert close(owner) == close(renter) == 409  # the owner has not been paid yet
    with app.app_context():
        db.session.get(Booking, booking_id).owner_paid_at = datetime(2020, 1, 2)
        db.session.commit()
    
    assert close(renter) == 200
    assert client.get('/api/my-bookings', headers=renter.headers).status_code == 401
    assert client.post('/api/auth/login', json={'email': renter.email, 'password': 'first-password'}).status_code == 401
    review = client.get(f'/api/equipment/{item}/reviews').get_json()['reviews'][0]
    assert review['reviewer_name'] == 'Deleted user'
    
    assert client.delete(f'/api/equipment/{item}', headers=owner.headers).status_code == 200
    assert [e['id'] for e in client.get('/api/my-equipment', headers=owner.headers).get_json()] == [other]
    for headers in ({}, owner.headers):
        assert client.get(f'/api/equipment/{item}', headers=headers).status_code == 404
    history = client.get('/api/owner-bookings', headers=owner.headers).get_json()
    assert [(b['id'], b['equipment']['name'], b['total_cost']) for b in history] == [(booking_id, 'Tent', 80)]
    
    assert client.delete(f'/api/admin/users/{owner.id}', headers=boss.headers).status_code == 200
    assert client.get(f'/api/equipment/{other}').status_code == 404
    with app.app_context():
        assert db.session.get(Booking, booking_id).total_cost == 80
        gone = db.session.get(User, owner.id)
        assert owner.email not in str(vars(gone)) and gone.phone is None
        db.session.delete(db.session.get(Booking, booking_id).review[0])
        db.session.delete(db.session.get(Booking, booking_id))
        db.session.commit()
    assert client.post('/api/auth/register', json={
        'email': owner.email, 'password': 'another-one', 'first_name': 'New', 'last_name': 'Start'}).status_code == 201


def test_admin_lists(app, client, signup):
    owner, boss = signup('owner'), admin(app, signup)
    item = post_item(client, owner)
    get = lambda path: client.get(f'/api/admin/{path}', headers=boss.headers).get_json()
    stats = get('dashboard/stats')
    assert stats['unchecked_equipment'] >= 1 and stats['fee_total'] >= 0
    listing = next(row for row in get('equipment?status=pending')['equipment'] if row['id'] == item)
    assert listing['owner_email'] == owner.email
    client.post(f'/api/admin/users/{owner.id}/ban', headers=boss.headers, json={'reason': 'Scam'})
    row = get(f'users?status=banned&search={owner.email}')['users'][0]
    assert row['is_banned'] and row['ban_reason'] == 'Scam' and row['listing_count'] == 1
    assert client.post(f'/api/admin/users/{boss.id}/ban', headers=boss.headers, json={}).status_code == 403
