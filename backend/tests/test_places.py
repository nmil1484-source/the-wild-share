"""Searching by distance, and the map"""
import os


def test_places_are_found_however_they_are_written(app):
    from src.places import locate, nearest_town, suggest
    reno = locate('Reno, NV')
    assert reno == locate('reno nevada') == locate(' RENO ,nv ') == locate('Reno')
    assert abs(reno[0] - 39.5) < 0.2 and abs(reno[1] + 119.8) < 0.2
    assert abs(locate('89501')[0] - reno[0]) < 0.2
    assert locate('Portland, ME') != locate('Portland, OR') == locate('Portland')
    assert locate('St. Louis, MO') == locate('saint louis missouri') and locate('New York, NY')[0] > 40
    for unknown in ('', None, 'Nevada', 'NV', 'Nowhereville, NV', '00000', 'nan'):
        assert locate(unknown) is None
    assert suggest('reno')[0] == 'Reno, NV' and 'Kansas City, MO' in suggest('kansas city') and suggest('r') == []
    assert nearest_town(39.53, -119.81) == 'Reno, NV'
    assert nearest_town(51.5, -0.1) is None


def test_search_by_distance(client, signup):
    owner, tag = signup('owner'), os.urandom(4).hex()

    def post(name, location):
        r = client.post('/api/equipment', headers=owner.headers, json={
            'name': name, 'description': tag, 'category': 'water', 'daily_price': 20, 'location': location})
        return r.get_json()['equipment']['id']

    def find(path='equipment', **params):
        return client.get(f'/api/{path}', query_string={'search': tag, **params}).get_json()

    ids = lambda found: [item['id'] for item in found['equipment']]
    reno, sparks, truckee, vegas = (post(t, t) for t in ('Reno, NV', 'Sparks, NV', 'Truckee, CA', 'Las Vegas, NV'))
    unknown = post('Ranch', 'Nowhereville, NV')

    near = find(location='Reno, NV', within=15, sort_by='distance')
    assert ids(near) == [reno, sparks] and near['near'] is True
    assert near['equipment'][0]['miles_away'] == 0 and 1 <= near['equipment'][1]['miles_away'] <= 8
    assert ids(find(location='Reno, NV', within=0)) == [reno]
    assert ids(find(location='Reno, NV', within=50, sort_by='distance')) == [reno, sparks, truckee]
    assert ids(find(location='89501', sort_by='distance')) == [reno, sparks, truckee]  # 25 miles
    assert sorted(ids(find(location='Nevada'))) == sorted([reno, sparks, vegas, unknown])
    assert ids(find(location='Nowhereville')) == [unknown]

    shown = find('equipment/map')
    assert sorted(ids(shown)) == sorted([reno, sparks, truckee, vegas]) and shown['total_count'] == 5
    assert ids(find('equipment/map', location='Las Vegas, NV')) == [vegas]
    assert client.get('/api/equipment/map?start_date=x&end_date=y').status_code == 400

    client.put(f'/api/equipment/{vegas}', headers=owner.headers, json={'location': 'Sparks, NV'})
    assert len(ids(find(location='Reno, NV', within=15))) == 3


def test_places_for_typing_and_near_me(client):
    assert client.get('/api/places?q=tahoe').get_json()['places'] is not None
    assert client.get('/api/places?q=reno').get_json()['places'][0] == 'Reno, NV'
    assert client.get('/api/places?latitude=39.53&longitude=-119.81').get_json() == {'places': ['Reno, NV']}
    assert client.get('/api/places?latitude=900&longitude=0').status_code == 400
    assert client.get('/api/places?latitude=nan&longitude=0').status_code == 400
