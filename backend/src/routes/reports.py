from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt_identity

from src.models.equipment import Equipment
from src.models.report import REASONS, Report
from src.models.user import db, User
from src.utils.email_notifications import SUPPORT_EMAIL, send_notice

reports_bp = Blueprint('reports', __name__)


@reports_bp.route('/reports', methods=['POST'])
@jwt_required()
def create_report():
    """Report a listing (equipment_id) or a person (user_id)"""
    reporter_id = int(get_jwt_identity())
    data = request.get_json()
    
    reason, note = data.get('reason'), data.get('note')
    note = note.strip()[:2000] if isinstance(note, str) else ''
    if not isinstance(reason, str) or reason not in REASONS:
        return jsonify({'error': 'Choose a reason'}), 400
    if reason == 'other' and not note:
        return jsonify({'error': 'Tell us what is wrong'}), 400
    
    equipment = db.session.get(Equipment, data['equipment_id']) if data.get('equipment_id') else None
    user = equipment.owner if equipment else db.session.get(User, data.get('user_id') or 0)
    if not user or user.deleted_at:
        return jsonify({'error': 'We could not find what you reported'}), 404
    if user.id == reporter_id:
        return jsonify({'error': 'You cannot report yourself'}), 400
    
    target = {'reporter_id': reporter_id, 'user_id': user.id, 'equipment_id': equipment.id if equipment else None}
    report = Report.query.filter_by(status='open', **target).first()
    is_new = report is None
    if is_new:
        report = Report(**target)
        db.session.add(report)
    report.reason, report.note = reason, note
    db.session.commit()
    
    if is_new:
        what = equipment.name if equipment else user.public_name
        send_notice(SUPPORT_EMAIL, f'New report: {what}', f'Someone reported {what}: {REASONS[reason]}. Open the admin page to decide.')
    return jsonify({'message': 'Thank you. We will look into it.'}), 201
