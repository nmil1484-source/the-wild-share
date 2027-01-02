"""
Two-way messages about a listing. A conversation is one listing, its owner and one renter.

Only the renter can start one. Phone numbers and email addresses are hidden until the two
have a booking that was accepted and paid, the same rule as on the booking itself.
"""
import re

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity

from src.models.user import db, User
from src.models.equipment import Equipment
from src.models.booking import Booking
from src.models.message import Message
from src.utils.email_notifications import send_new_message_notification_email

messages_bp = Blueprint('messages', __name__)

MAX_MESSAGE_LENGTH = 2000
PAGE_SIZE = 100
HIDDEN = '[hidden until a booking is paid]'
EMAIL = re.compile(r'[\w.+-]+\s*@\s*[\w-]+(?:\.[\w-]+)+')
PHONE = re.compile(r'(?<!\d)\+?(?:\d[\s().-]{0,3}){9,14}\d(?!\d)')


def hide_contact_details(text):
    return PHONE.sub(HIDDEN, EMAIL.sub(HIDDEN, text))


def conversation(equipment_id, *people):
    return Message.query.filter(
        Message.equipment_id == equipment_id, Message.sender_id.in_(people), Message.receiver_id.in_(people))


def renter_bookings(equipment_id, renter_id):
    return Booking.query.filter_by(equipment_id=equipment_id, renter_id=renter_id).filter(Booking.status != 'unpaid').all()


def find_partner(equipment, user_id, partner_id):
    """Who the user is talking to, or (None, reason)"""
    if user_id != equipment.owner_id:
        return equipment.owner, None
    partner = db.session.get(User, partner_id) if partner_id and partner_id != user_id else None
    if not partner or not (conversation(equipment.id, user_id, partner.id).first()
                           or renter_bookings(equipment.id, partner.id)):
        return None, 'You can reply once a renter messages you or asks to book'
    return partner, None


@messages_bp.route('/equipment/<int:equipment_id>/messages', methods=['POST'])
@jwt_required()
def send_message(equipment_id):
    """Send a message about a listing. An owner also passes partner_id, the renter to answer."""
    user_id = int(get_jwt_identity())
    data = request.get_json()
    
    text = data.get('message')
    text = text.strip() if isinstance(text, str) else ''
    if not text:
        return jsonify({'error': 'Message is required'}), 400
    if len(text) > MAX_MESSAGE_LENGTH:
        return jsonify({'error': f'Messages can be at most {MAX_MESSAGE_LENGTH} characters'}), 400
    
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment:
        return jsonify({'error': 'Equipment not found'}), 404
    
    if equipment.deleted_at:
        return jsonify({'error': 'This listing was removed, so you can no longer write about it'}), 400
    
    partner, error = find_partner(equipment, user_id, data.get('partner_id'))
    if error:
        return jsonify({'error': error}), 400
    
    if partner.deleted_at:
        return jsonify({'error': 'This person closed their account'}), 400
    
    renter_id = partner.id if user_id == equipment.owner_id else user_id
    if not any(booking.contact_is_shared for booking in renter_bookings(equipment_id, renter_id)):
        text = hide_contact_details(text)
    
    # One email until they read it, not one per message
    already_told = conversation(equipment_id, user_id, partner.id).filter_by(receiver_id=partner.id, is_read=False).first()
    
    message = Message(equipment_id=equipment_id, sender_id=user_id, receiver_id=partner.id, message=text)
    db.session.add(message)
    db.session.commit()
    
    if not already_told:
        try:
            send_new_message_notification_email(message, message.sender, partner, equipment)
        except Exception as e:
            print(f'Error sending message notification email: {e}')
    
    return jsonify({'message': 'Message sent successfully', 'data': message.to_dict()}), 201


@messages_bp.route('/equipment/<int:equipment_id>/messages', methods=['GET'])
@jwt_required()
def get_conversation(equipment_id):
    """
    One conversation, oldest first, marked as read.
    
    Returns the newest 100 messages. Pass before=<message id> for the 100 before that one, or
    after=<message id> for only what is new.
    """
    user_id = int(get_jwt_identity())
    equipment = db.session.get(Equipment, equipment_id)
    if not equipment:
        return jsonify({'error': 'Equipment not found'}), 404
    
    partner, error = find_partner(equipment, user_id, request.args.get('partner_id', type=int))
    if error:
        return jsonify({'error': error}), 400
    
    messages = conversation(equipment_id, user_id, partner.id)
    unread = messages.filter_by(receiver_id=user_id, is_read=False)
    if unread.update({'is_read': True}, synchronize_session=False):
        db.session.commit()
    
    before, after = request.args.get('before', type=int), request.args.get('after', type=int)
    if after:
        page = messages.filter(Message.id > after).order_by(Message.id).limit(PAGE_SIZE).all()
    else:
        if before:
            messages = messages.filter(Message.id < before)
        page = messages.order_by(Message.id.desc()).limit(PAGE_SIZE).all()[::-1]
    return jsonify([message.to_dict() for message in page]), 200


@messages_bp.route('/messages', methods=['GET'])
@jwt_required()
def get_my_conversations():
    """The inbox: one entry per conversation, latest first"""
    user_id = int(get_jwt_identity())
    mine = db.or_(Message.sender_id == user_id, Message.receiver_id == user_id)
    partner_id = db.case((Message.sender_id == user_id, Message.receiver_id), else_=Message.sender_id)
    unread = db.case((db.and_(Message.receiver_id == user_id, Message.is_read.is_(False)), 1), else_=0)
    
    # Let the database group, so a long history doesn't slow the inbox down
    groups = db.session.query(
        partner_id.label('partner_id'), db.func.max(Message.id).label('last_id'), db.func.sum(unread).label('unread')
    ).filter(mine).group_by(Message.equipment_id, partner_id).order_by(db.func.max(Message.id).desc()).all()
    last = {m.id: m for m in Message.query.filter(Message.id.in_([g.last_id for g in groups]))}
    
    result = []
    for group in groups:
        message = last[group.last_id]
        partner = message.receiver if message.sender_id == user_id else message.sender
        result.append({
            'equipment_id': message.equipment_id,
            'equipment_name': message.equipment.name,
            'partner_id': partner.id,
            'partner_name': partner.public_name,
            'partner_image_url': partner.profile_image_url,
            'last_message': message.message,
            'last_message_time': message.to_dict()['created_at'],
            'unread_count': int(group.unread)
        })
    return jsonify(result), 200


@messages_bp.route('/messages/unread-count', methods=['GET'])
@jwt_required()
def get_unread_count():
    """Counts for the badges in the menu: unread messages, and booking requests waiting for the owner"""
    user_id = int(get_jwt_identity())
    unread_count = Message.query.filter_by(receiver_id=user_id, is_read=False).count()
    request_count = Booking.query.join(Equipment).filter(
        Equipment.owner_id == user_id, Booking.status == 'pending').count()
    return jsonify({'unread_count': unread_count, 'request_count': request_count}), 200
