"""Finding listings by place: matching the "City, State" text, and distance between towns"""
import csv
import math
import os
import re
from functools import lru_cache

from sqlalchemy import and_, or_

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
MILES_PER_DEGREE = 69.1

STATES = {
    'alabama': 'AL', 'alaska': 'AK', 'arizona': 'AZ', 'arkansas': 'AR', 'california': 'CA', 'colorado': 'CO',
    'connecticut': 'CT', 'delaware': 'DE', 'district of columbia': 'DC', 'florida': 'FL', 'georgia': 'GA',
    'hawaii': 'HI', 'idaho': 'ID', 'illinois': 'IL', 'indiana': 'IN', 'iowa': 'IA', 'kansas': 'KS',
    'kentucky': 'KY', 'louisiana': 'LA', 'maine': 'ME', 'maryland': 'MD', 'massachusetts': 'MA',
    'michigan': 'MI', 'minnesota': 'MN', 'mississippi': 'MS', 'missouri': 'MO', 'montana': 'MT',
    'nebraska': 'NE', 'nevada': 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM',
    'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', 'ohio': 'OH', 'oklahoma': 'OK',
    'oregon': 'OR', 'pennsylvania': 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD',
    'tennessee': 'TN', 'texas': 'TX', 'utah': 'UT', 'vermont': 'VT', 'virginia': 'VA', 'washington': 'WA',
    'west virginia': 'WV', 'wisconsin': 'WI', 'wyoming': 'WY',
}
NAMES = {code: name for name, code in STATES.items()}


def place_matches(column, place):
    """
    A condition for "Reno", "Reno, NV", "reno nv", "NV" or "Nevada".
    
    Listings may spell the state either way, and "CA" must not match "Chicago".
    """
    parts = [part.strip() for part in place.split(',') if part.strip()]
    last_words = parts[-1].split() if parts else []
    if len(last_words) > 1 and last_words[-1].upper() in NAMES:
        parts[-1:] = [' '.join(last_words[:-1]), last_words[-1]]
    
    conditions = []
    for part in parts:
        code = STATES.get(part.lower()) or (part.upper() if part.upper() in NAMES else None)
        if code:
            conditions.append(or_(column.iendswith(f' {code}'), column.icontains(f' {code} '), column.icontains(NAMES[code])))
        else:
            conditions.append(column.icontains(part, autoescape=True))
    return and_(True, *conditions)


def read_rows(name):
    with open(os.path.join(DATA, name), encoding='utf-8', newline='') as f:
        yield from csv.reader(f)


@lru_cache(maxsize=1)
def towns():
    """(name, state, latitude, longitude), largest first"""
    return [(name, state, float(lat), float(lon)) for name, state, lat, lon in read_rows('us_places.csv')]


def simplify(text):
    """One spelling for "St. Louis, MO", "saint louis mo" and "St Louis  MO" """
    words = ' '.join((text or '').lower().replace(',', ' ').replace('.', '').split())
    return re.sub(r'\b(saint|fort|mount) ', lambda found: {'saint': 'st ', 'fort': 'ft ', 'mount': 'mt '}[found[1]], words)


@lru_cache(maxsize=1)
def places():
    """Every way to write a known place -> (latitude, longitude). A name alone means the largest town called that."""
    found = {code: (float(lat), float(lon)) for code, lat, lon in read_rows('us_zips.csv')}
    for name, state, lat, lon in towns():
        found.setdefault(f'{simplify(name)} {state.lower()}', (lat, lon))
        found.setdefault(simplify(name), (lat, lon))
    found['new york ny'] = found['new york city ny']
    return found


def locate(text):
    """(latitude, longitude) of "Reno, NV", "reno nevada", "Reno" or "89501", or None"""
    words = simplify(text)
    if words in STATES or words.upper() in NAMES:
        return None
    for name, code in STATES.items():
        if words.endswith(f' {name}') and f'{words[:-len(name)]}{code.lower()}' in places():
            return places()[f'{words[:-len(name)]}{code.lower()}']
    return places().get(words)


def suggest(text, limit=8):
    """Towns whose name starts with `text`, largest first"""
    start = simplify(text)
    if len(start) < 2:
        return []
    found = []
    for name, state, _, _ in towns():
        if simplify(f'{name} {state}').startswith(start):
            found.append(f'{name}, {state}')
            if len(found) == limit:
                break
    return found


def nearest_town(lat, lon):
    """The closest town in the list, or None when it is far away, such as abroad"""
    def squared(town):
        return (town[2] - lat) ** 2 + ((town[3] - lon) * math.cos(math.radians(lat))) ** 2
    town = min(towns(), key=squared)
    return f'{town[0]}, {town[1]}' if math.sqrt(squared(town)) * MILES_PER_DEGREE < 60 else None


def squared_miles(latitude, longitude, center):
    """Works on columns too. Treats the area as flat, which is close enough for a few hundred miles."""
    lat, lon = center
    north = (latitude - lat) * MILES_PER_DEGREE
    east = (longitude - lon) * (MILES_PER_DEGREE * math.cos(math.radians(lat)))
    return north * north + east * east
