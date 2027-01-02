"""
What may be listed. The site is for outdoor gear, not vehicles or household appliances.

Only the listing's name is checked, and only for the thing being rented: "Jeep Wrangler" is
refused, "Jeep roof rack" and "Roof tent for a Jeep" are fine. It stops honest mistakes.
Anything that slips through can be reported, and an admin can hide it.
"""
import re

VEHICLES = r"""
    (?<!toy\ )(?<!rc\ )(?<!cable\ )cars? | (?<!hand\ )(?<!skateboard\ )(?<!longboard\ )(?<!skate\ )trucks? | automobiles? | suvs? | (?:mini|camper\ ?|cargo\ |sprinter\ )?vans?
    | jeeps? | jeep\ \w+ | (?:toyota\ )?(?:tacoma|4runner|tundra) | ford\ f\ ?\d{3} | (?:motor|auto)\ vehicles? | sedans? | pickups?
    | motor\ ?(?:cycle|bike|home|boat|scooter)s? | dirt\ ?bikes? | pit\ bikes? | mopeds? | vespas? | harleys? | harley\ davidson(?:\ \w+)?
    | atvs? | utvs? | quad\ ?bikes? | quads? | (?:four|4)\ ?wheelers? | dune\ bugg(?:y|ies) | go\ ?karts? | golf\ carts?
    | snow\ ?mobiles? | jet\ ?skis? | wave\ ?runners? | sea\ ?doos? | (?:speed|power|pontoon)\ ?boats? | rvs? | tractors?
"""
APPLIANCES = r"""
    (?<!pressure\ )(?<!power\ )washers? | washing\ machines? | dish\ ?washers? | (?<!boot\ )(?<!glove\ )(?<!wader\ )dryers?
    | refrigerators? | fridges? | freezers? | (?:microwave|toaster)s? | (?:microwave\ |toaster\ )?ovens? | air\ conditioners? | vacuums? | vacuum\ cleaners?
"""
# Words that make an "appliance" camping gear
OUTDOOR = re.compile(r'\b(camp\w*|portable|outdoor|12 ?v(olt)?|solar|travel|car|rv|truck|dutch|pizza|backpack\w*)\b')
# What comes after these describes the item: "tent for a truck", "kayak with car rack"
NEXT_PART = re.compile(r'[,;:/|()+&]| - |\b(?:with|and|plus|or)\b')
DETAIL = re.compile(r'\b(?:for|fits?|from|in|on|to|by|of)\b.*')
# Words that can follow the item without changing what it is: "jet ski 2019 rental"
TRAILING = r'(?:\ (?:\S*\d\S*|rentals?|sale|hire|new|used|electric|gas|doors?|seater|wheel|drive))*$'


def _ends_with(words):
    return re.compile(rf'(?:^|(?<=\ ))(?:{words}){TRAILING}', re.VERBOSE)


VEHICLE, APPLIANCE = _ends_with(VEHICLES), _ends_with(APPLIANCES)

MESSAGE = ('The Wild Share is for outdoor gear, so {} can\'t be listed. '
           'If this is something else, such as a rack or a cover, say so in the name.')


def name_problem(name):
    """Why this name can't be listed, or None"""
    for part in NEXT_PART.split(str(name or '').lower()):
        part = ' '.join(re.sub(r'[^\w.]', ' ', DETAIL.sub('', part)).split()).strip('.')
        if VEHICLE.search(part):
            return MESSAGE.format('cars, motorcycles, motorboats and other motor vehicles')
        if APPLIANCE.search(part) and not OUTDOOR.search(part):
            return MESSAGE.format('household appliances')
    return None
