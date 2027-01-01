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
