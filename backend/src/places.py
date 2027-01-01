"""Matching what people type for a place against a listing's "City, State" text"""
from sqlalchemy import and_, or_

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
