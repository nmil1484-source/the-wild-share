import pytest

from helpers import post_item


@pytest.mark.parametrize('name', [
    'Jeep Wrangler', '2019 Jeep Wrangler 4 door', 'Car', 'Ford F-150', 'Pickup truck for rent', 'Toyota Tacoma with roof rack', 'Camper van', 'Class C RV',
    '29ft RV', 'Motorcycle', 'Harley-Davidson Sportster', 'Honda dirt bike 250cc', 'Dirtbike', 'ATV', 'Four wheeler', 'Golf cart', 'Snowmobile 2020',
    'Jet-Ski', 'Jet ski rental', 'Pontoon boat', 'Motor boat, seats 6', 'Kayak and motorcycle', 'MOTORHOME',
    'Washing machine', 'LG washer', 'Washer/dryer', 'Dishwasher', 'Refrigerator', 'Mini fridge', 'Microwave', 'Microwave oven', 'Air conditioner', 'Vacuum cleaner',
    'Shotgun', 'Hunting rifle', 'BB gun', 'Ammo', 'Crossbow', 'Compound bow',
    'Climbing rope 60m', 'Climbing gear', 'Scuba gear', 'Scuba tank', 'Dive regulator', 'Avalanche beacon', 'Child car seat', 'Paraglider',
])
def test_things_that_do_not_belong_are_refused(client, signup, name):
    owner = signup('owner')
    r = client.post('/api/equipment', headers=owner.headers, json={'name': name, 'description': 'x', 'category': 'gear', 'daily_price': 40})
    assert r.status_code == 400 and "can't be listed" in r.get_json()['error'], name


@pytest.mark.parametrize('name', [
    'Practice kayak with paddles', 'Two-person kayak', 'Mountain bike', 'Electric bike', 'E-bike 750W', 'Car roof rack', 'Bike rack for car', 'Kayak with car rack',
    'Truck bed tent', 'Rooftop tent fits Jeep', 'Jeep roof rack', 'Motorcycle helmet', 'ATV ramp', 'RV water hose', 'Hitch cargo carrier', 'Canoe', 'Fishing boat', 'Inflatable boat',
    'Camp stove', 'Portable fridge', '12V car fridge', 'Camping oven', 'Dutch oven', 'Portable pizza oven', 'Pressure washer', 'Boot dryer', 'Portable power station',
    'Generator for RV', 'Cooler', 'Starlink Mini', 'Solar panel 200W', 'Paddle board', 'Skateboard trucks', 'Gun safe', 'Rifle case', 'Paintball gun', 'Camp knife', 'Life jacket', 'Wetsuit', 'Snorkel set', 'Climbing shoes', 'Hammock straps and carabiners',
    'Bike helmet', 'Car seat cover', 'Fishing rod and reel', 'Dry bag', 'Sleeping bag, good to 20F', 'Hammock',
])
def test_outdoor_gear_is_allowed(name):
    from src.allowed_gear import name_problem
    assert name_problem(name) is None


def test_a_listing_cannot_be_renamed_to_a_vehicle(client, signup):
    owner = signup('owner')
    url = f'/api/equipment/{post_item(client, owner)}'
    assert client.put(url, headers=owner.headers, json={'name': 'Jeep Wrangler'}).status_code == 400
    assert client.put(url, headers=owner.headers, json={'daily_price': 20}).status_code == 200
    assert client.get(url).get_json()['name'] == 'Tent'
