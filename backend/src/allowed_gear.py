"""
What may be listed. The site is for outdoor gear, not vehicles, household appliances or weapons.
Gear that someone's life hangs on is out too: a hidden fault in a rented rope can kill.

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
WEAPONS = r"""
    firearms? | (?:shot|hand|air|bb|pellet|machine)\ ?guns? | (?<!nerf\ )(?<!paintball\ )(?<!water\ )(?<!heat\ )(?<!glue\ )(?<!nail\ )(?<!massage\ )(?<!spray\ )(?<!grease\ )guns?
    | (?:air\ )?rifles? | pistols? | revolvers? | ammo | ammunition | cross\ ?bows? | (?:compound|recurve|hunting)\ bows? | weapons?
"""
LIFE_SAFETY = r"""
    climbing\ (?:ropes?|harness(?:es)?|gear|equipment|kits?|sets?|cams?|carabiners?|protection|helmets?) | belay\ devices? | rappell?ing\ (?:gear|kits?|equipment)
    | scuba | (?:scuba|diving|dive)\ (?:gear|sets?|kits?|equipment|tanks?|regulators?|computers?|bcds?) | rebreathers?
    | avalanche\ (?:beacons?|transceivers?|airbags?|air\ bags?|probes?|gear|kits?|packs?|backpacks?) | (?:child\ |baby\ |infant\ )?car\ seats? | booster\ seats?
    | parachutes? | paragliders? | hang\ gliders? | wingsuits?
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


VEHICLE, APPLIANCE, WEAPON, SAFETY = map(_ends_with, (VEHICLES, APPLIANCES, WEAPONS, LIFE_SAFETY))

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
        if WEAPON.search(part):
            return MESSAGE.format('guns, bows and other weapons')
        if SAFETY.search(part):
            return ('Climbing, scuba, avalanche and other gear that someone\'s life depends on can\'t be listed, '
                    'because renters cannot tell if it has a hidden fault.')
    return None
