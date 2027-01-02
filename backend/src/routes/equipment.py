import math
import re

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from src import agreements, photos
from src.allowed_gear import name_problem
from src.models.user import db, User
from src.models.equipment import Equipment
from src.models.review import Review
from src.rental_payments import RENTAL_FEE_MINIMUM
from src.places import locate, nearest_town, place_matches, squared_miles, suggest
from src.closing import close_listing, listing_is_busy
from src.routes.bookings import can_take_bookings, open_for, parse_dates
from src.routes.messages import hide_contact_details
from datetime import datetime
from sqlalchemy import or_, case, func

equipment_bp = Blueprint('equipment', __name__)


def location_problem(data):
    """Listings are public, so keep street addresses out of the location"""
    if re.search(r'\d+\s+[A-Za-z]', data.get('location') or ''):
        return 'Location is shown to everyone, so enter only a city and state. Put the street address under Pickup Address.'
    return None


def to_owner_dict(equipment):
    return {**equipment.to_dict(), 'pickup_address': equipment.pickup_address,
            'rejection_reason': equipment.rejection_reason if equipment.approval_status == 'rejected' else None}


MAP_LIMIT = 500


class BadSearch(Exception):
    """The message is shown to the person"""


@equipment_bp.errorhandler(BadSearch)
def bad_search(e):
    return jsonify({'error': str(e)}), 400


def search_listings():
    """
    The listings that match the address, in order, and the place they are near if we know where it is
    
    Query Parameters:
    - search: words that must all appear in the name, description, specs, category or location
    - location: a city, a state, both, or a ZIP code
    - within: miles around that place (default 25). 0 means only listings that name the place.
    - category
    - min_price, max_price: daily price
    - start_date, end_date: only items that can be booked for all of these days
    - sort_by: newest (default, promoted first), price_asc, price_desc, rating, distance, featured (for the home page)
    """
    query = Equipment.listed()
    
    for word in request.args.get('search', '').split()[:10]:
        query = query.filter(or_(*(
            column.icontains(word, autoescape=True)
            for column in (Equipment.name, Equipment.description, Equipment.capacity_spec, Equipment.category, Equipment.location)
        )))
    
    place = request.args.get('location', '').strip()
    center = locate(place)
    away = squared_miles(Equipment.latitude, Equipment.longitude, center) if center else None
    within = min(max(request.args.get('within', 25, type=int), 0), 500)
    if place and center and within:
        query = query.filter(or_(place_matches(Equipment.location, place), away <= within * within))
    elif place:
        query = query.filter(place_matches(Equipment.location, place))
    
    category = request.args.get('category')
    if category and category != 'all':
        query = query.filter(Equipment.category == category)
    
    min_price = request.args.get('min_price', type=float)
    if min_price is not None:
        query = query.filter(Equipment.daily_price >= min_price)
    
    max_price = request.args.get('max_price', type=float)
    if max_price is not None:
        query = query.filter(Equipment.daily_price <= max_price)
    
    if request.args.get('start_date') or request.args.get('end_date'):
        start, end, error = parse_dates(request.args)
        if error:
            raise BadSearch(error)
        query = query.filter(*open_for(start, end))
    
    # Listings with an active paid boost come first, and the website labels them
    now = datetime.utcnow()
    boosted_first = case((Equipment.boost_expires_at > now, 0), else_=1)
    newest = (Equipment.created_at.desc(), Equipment.id.desc())
    orders = {
        'price_asc': (Equipment.daily_price.asc(), *newest),
        'price_desc': (Equipment.daily_price.desc(), *newest),
        'rating': (func.coalesce(Equipment.average_rating, 0).desc(), *newest),
        'featured': (case((Equipment.homepage_featured_expires_at > now, 0), else_=1), boosted_first, *newest),
    }
    if center:
        orders['distance'] = (away.is_(None), away, *newest)
    query = query.order_by(*orders.get(request.args.get('sort_by'), (boosted_first, *newest)))
    return query, center


def to_search_dict(item, center):
    result = item.to_dict()
    if center and item.latitude is not None:
        result['miles_away'] = round(math.sqrt(squared_miles(item.latitude, item.longitude, center)))
    return result


@equipment_bp.route('/equipment', methods=['GET'])
def get_all_equipment():
    """One page of search_listings. Takes its filters, limit (default 50, at most 100) and offset."""
    query, center = search_listings()
    limit = min(max(request.args.get('limit', 50, type=int), 1), 100)
    offset = max(request.args.get('offset', 0, type=int), 0)
    
    # Get total count before pagination
    total_count = query.count()
    
    # Apply pagination
    equipment_list = query.limit(limit).offset(offset).all()
    
    # Return results with metadata
    return jsonify({
        'equipment': [to_search_dict(item, center) for item in equipment_list],
        'near': bool(center),
        'total_count': total_count,
        'limit': limit,
        'offset': offset,
        'has_more': (offset + limit) < total_count
    }), 200

@equipment_bp.route('/equipment/map', methods=['GET'])
def get_equipment_map():
    """The same search as points on a map, at the town and not the address"""
    query, center = search_listings()
    found = query.filter(Equipment.latitude.isnot(None))
    return jsonify({
        'equipment': [to_search_dict(item, center) for item in found.limit(MAP_LIMIT)],
        'total_count': query.order_by(None).count(),
        'center': center,
    }), 200


@equipment_bp.route('/places', methods=['GET'])
def get_places():
    """Suggest towns for `q`, or name the town closest to `latitude` and `longitude`"""
    latitude, longitude = (request.args.get(name, type=float) for name in ('latitude', 'longitude'))
    if latitude is None or longitude is None:
        return jsonify({'places': suggest(request.args.get('q', ''))}), 200
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        raise BadSearch('We could not use that location')
    town = nearest_town(latitude, longitude)
    return jsonify({'places': [town] if town else []}), 200


@equipment_bp.route('/equipment/search', methods=['GET'])
def search_equipment():
    """
    Dedicated search endpoint with autocomplete support
    Returns matching equipment names and categories
    """
    search_term = request.args.get('q', '').strip()
    
    if not search_term or len(search_term) < 2:
        return jsonify({'suggestions': []}), 200
    
    search_pattern = f"%{search_term}%"
    
    # Search in equipment names
    equipment_matches = Equipment.listed().filter(
        Equipment.name.ilike(search_pattern)
    ).limit(10).all()
    
    suggestions = []
    for item in equipment_matches:
        suggestions.append({
            'type': 'equipment',
            'id': item.id,
            'name': item.name,
            'category': item.category,
            'price': item.daily_price,
            'image_url': item.image_url
        })
    
    return jsonify({'suggestions': suggestions}), 200

@equipment_bp.route('/equipment/filters', methods=['GET'])
def get_filter_options():
    """
    Get available filter options (categories, price range, locations)
    Useful for building filter UI
    """
    
    # Get all unique categories
    categories = Equipment.listed().with_entities(Equipment.category).distinct().all()
    categories = [cat[0] for cat in categories if cat[0]]
    
    # Get price range
    price_stats = Equipment.listed().with_entities(
        func.min(Equipment.daily_price).label('min_price'),
        func.max(Equipment.daily_price).label('max_price'),
        func.avg(Equipment.daily_price).label('avg_price')
    ).first()
    
    # Get available locations (cities and states)
    locations = Equipment.listed().join(Equipment.owner).with_entities(User.city, User.state).filter(
        User.city.isnot(None),
        User.state.isnot(None)
    ).distinct().all()
    
    cities = list(set([loc.city for loc in locations if loc.city]))
    states = list(set([loc.state for loc in locations if loc.state]))
    
    return jsonify({
        'categories': sorted(categories),
        'price_range': {
            'min': float(price_stats.min_price) if price_stats.min_price else 0,
            'max': float(price_stats.max_price) if price_stats.max_price else 1000,
            'avg': float(price_stats.avg_price) if price_stats.avg_price else 100
        },
        'locations': {
            'cities': sorted(cities),
            'states': sorted(states)
        }
    }), 200

@equipment_bp.route('/equipment/<int:equipment_id>', methods=['GET'])
@jwt_required(optional=True)
def get_equipment(equipment_id):
    """Get a specific equipment item with owner details"""
    equipment = db.session.get(Equipment, equipment_id)
    
    if not equipment or equipment.deleted_at or not (equipment.is_public or get_jwt_identity() == str(equipment.owner_id)):
        return jsonify({'error': 'Equipment not found'}), 404
    
    owner = equipment.owner
    rating, review_count = db.session.query(
        func.avg(Review.owner_rating), func.count(Review.id)
    ).filter(Review.reviewee_id == owner.id).one()
    
    equipment_data = equipment.to_dict()
    equipment_data['can_book'] = can_take_bookings(equipment)
    equipment_data['owner'].update(
        bio=hide_contact_details(owner.bio or ''),
        city=owner.city,
        state=owner.state,
        average_rating=round(float(rating), 1) if rating else 0,
        review_count=review_count
    )
    return jsonify(equipment_data), 200

def details_problem(data):
    if data.get('condition') and data['condition'] not in Equipment.CONDITIONS:
        return 'Choose the condition from the list'
    if len(str(data.get('whats_included') or '')) > 1000:
        return 'Keep the list of what is included under 1,000 characters'
    return None


def price_problem(data):
    """A price has to leave the owner something after the smallest fee"""
    for name in ('daily_price', 'weekly_price', 'monthly_price'):
        if name in data and (data[name] or name == 'daily_price'):
            try:
                price = float(data[name])
            except (TypeError, ValueError):
                return 'Enter prices as numbers'
            if not math.isfinite(price) or price <= RENTAL_FEE_MINIMUM:
                return f'Each price must be more than ${RENTAL_FEE_MINIMUM:g}, which is our smallest service fee.'
    return None


@equipment_bp.route('/equipment/price-guide', methods=['GET'])
def get_price_guide():
    """What most listings in a category cost per day. Empty until there are enough to compare."""
    prices = sorted(row.daily_price for row in Equipment.listed().filter(
        Equipment.category == request.args.get('category')).with_entities(Equipment.daily_price))
    if len(prices) < 5:
        return jsonify({}), 200
    return jsonify({'low': prices[len(prices) // 4], 'high': prices[len(prices) * 3 // 4], 'count': len(prices)}), 200


@equipment_bp.route('/equipment', methods=['POST'])
@jwt_required()
def create_equipment():
    """Create a new equipment listing (owner only)"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    
    if not user:
        return jsonify({'error': 'User not found'}), 404
    
    # Check if user is an owner
    if user.user_type not in ['owner', 'both']:
        return jsonify({'error': 'Only equipment owners can create listings'}), 403
    
    # No Stripe Connect required anymore - pay-per-boost model!
    # Users can list for free, only pay to boost listings
    
    data = request.get_json()
    
    # Validate required fields
    required_fields = ['name', 'description', 'category', 'daily_price']
    for field in required_fields:
        if field not in data:
            return jsonify({'error': f'{field} is required'}), 400
    
    # Handle image URLs (support both single and multiple)
    import json
    problem = name_problem(data['name']) or location_problem(data) or price_problem(data) or details_problem(data)
    if problem:
        return jsonify({'error': problem}), 400
    image_urls = data.get('image_urls', [])
    if not image_urls and data.get('image_url'):
        image_urls = [data.get('image_url')]
    
    # Create new equipment
    new_equipment = Equipment(
        owner_id=user_id,
        name=data['name'],
        description=data['description'],
        category=data['category'],
        daily_price=float(data['daily_price']),
        weekly_price=float(data['weekly_price']) if data.get('weekly_price') else None,
        monthly_price=float(data['monthly_price']) if data.get('monthly_price') else None,
        capacity_spec=data.get('capacity_spec'),
        condition=data.get('condition') or None,
        whats_included=data.get('whats_included'),
        image_url=image_urls[0] if image_urls else None,  # First image as primary
        image_urls=json.dumps(image_urls) if image_urls else None,  # All images as JSON
        location=data.get('location'),
        pickup_address=data.get('pickup_address'),
        security_deposit=float(data.get('security_deposit') or 0),  # Damage limit
        is_available=data.get('is_available', True)
    )
    
    db.session.add(new_equipment)
    db.session.flush()
    try:
        agreements.record('listing', data.get('agreement'), f'{user.first_name} {user.last_name}',
                          user_id=user_id, equipment_id=new_equipment.id)
    except agreements.AgreementProblem as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400
    db.session.commit()
    
    return jsonify({
        'message': 'Equipment created successfully',
        'equipment': new_equipment.to_dict()
    }), 201

@equipment_bp.route('/equipment/<int:equipment_id>', methods=['PUT'])
@jwt_required()
def update_equipment(equipment_id):
    """Update an equipment listing (owner only)"""
    user_id = int(get_jwt_identity())
    equipment = Equipment.query.get(equipment_id)
    
    if not equipment or equipment.deleted_at:
        return jsonify({'error': 'Equipment not found'}), 404
    
    # Check if user is the owner
    if equipment.owner_id != user_id:
        return jsonify({'error': 'You can only update your own equipment'}), 403
    
    data = request.get_json()
    problem = name_problem(data.get('name')) or location_problem(data) or price_problem(data) or details_problem(data)
    if problem:
        return jsonify({'error': problem}), 400
    
    photos_before = equipment.photos
    
    # Update allowed fields
    if 'name' in data:
        equipment.name = data['name']
    if 'description' in data:
        equipment.description = data['description']
    if 'category' in data:
        equipment.category = data['category']
    if 'daily_price' in data:
        equipment.daily_price = float(data['daily_price'])
    if 'weekly_price' in data:
        equipment.weekly_price = float(data['weekly_price']) if data['weekly_price'] else None
    if 'monthly_price' in data:
        equipment.monthly_price = float(data['monthly_price']) if data['monthly_price'] else None
    if 'capacity_spec' in data:
        equipment.capacity_spec = data['capacity_spec']
    if 'condition' in data:
        equipment.condition = data['condition'] or None
    if 'whats_included' in data:
        equipment.whats_included = data['whats_included']
    if 'image_urls' in data:
        import json
        image_urls = data['image_urls']
        equipment.image_url = image_urls[0] if image_urls else None
        equipment.image_urls = json.dumps(image_urls) if image_urls else None
    elif 'image_url' in data:
        equipment.image_url = data['image_url']
        equipment.image_urls = json.dumps([data['image_url']]) if data['image_url'] else None
    if 'location' in data:
        equipment.location = data['location']
    if 'pickup_address' in data:
        equipment.pickup_address = data['pickup_address']
    if 'security_deposit' in data:
        equipment.security_deposit = float(data['security_deposit'] or 0)
    if 'is_available' in data:
        equipment.is_available = data['is_available']
    
    photos.forget(user_id, photos_before, keep=equipment.photos)
    db.session.commit()
    
    return jsonify({
        'message': 'Equipment updated successfully',
        'equipment': equipment.to_dict()
    }), 200

@equipment_bp.route('/equipment/<int:equipment_id>', methods=['DELETE'])
@jwt_required()
def delete_equipment(equipment_id):
    """Delete an equipment listing (owner only)"""
    user_id = int(get_jwt_identity())
    equipment = Equipment.query.get(equipment_id)
    
    if not equipment or equipment.deleted_at:
        return jsonify({'error': 'Equipment not found'}), 404
    
    # Check if user is the owner
    if equipment.owner_id != user_id:
        return jsonify({'error': 'You can only delete your own equipment'}), 403
    
    if listing_is_busy(equipment):
        return jsonify({'error': 'This listing has open requests, bookings or payments. Finish or cancel them first.'}), 409
    
    close_listing(equipment)
    db.session.commit()
    
    return jsonify({'message': 'Equipment deleted successfully'}), 200

@equipment_bp.route('/my-equipment', methods=['GET'])
@jwt_required()
def get_my_equipment():
    """Get all equipment owned by the current user"""
    user_id = int(get_jwt_identity())
    equipment_list = Equipment.query.filter_by(owner_id=user_id, deleted_at=None).order_by(Equipment.id.desc()).all()
    
    return jsonify([to_owner_dict(item) for item in equipment_list]), 200

