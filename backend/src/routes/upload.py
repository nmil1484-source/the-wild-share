"""Photo uploads. See src/photos.py for where they are kept."""
import base64
import binascii

from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from src import photos

upload_bp = Blueprint('upload', __name__)

MAX_PHOTOS = 5


@upload_bp.errorhandler(photos.BadPhoto)
def bad_photo(e):
    return jsonify({'error': str(e)}), 400


@upload_bp.errorhandler(BotoCoreError)
@upload_bp.errorhandler(ClientError)
def storage_failed(e):
    print(f'Photo storage failed: {e}')
    return jsonify({'error': 'We could not save your photo. Please try again.'}), 502


@upload_bp.route('/upload/image', methods=['POST'])
@jwt_required()
def upload_image():
    """One photo, as a file called "file" or as base64 text in JSON"""
    if request.is_json:
        text = (request.get_json() or {}).get('image')
        if not isinstance(text, str):
            return jsonify({'error': 'No image data provided'}), 400
        try:
            data = base64.b64decode(text.split('base64,')[-1], validate=True)
        except (binascii.Error, ValueError):
            raise photos.BadPhoto('We could not read that image')
    elif 'file' in request.files:
        data = request.files['file'].read()
    else:
        return jsonify({'error': 'No file provided'}), 400
    return jsonify({'message': 'Image uploaded successfully', 'image_url': photos.save(data, int(get_jwt_identity()))}), 201


@upload_bp.route('/upload/images', methods=['POST'])
@jwt_required()
def upload_multiple_images():
    """Up to five photos, as files called "files". All of them are kept, or none."""
    files = [file.read() for file in request.files.getlist('files')]
    if not files:
        return jsonify({'error': 'No files provided'}), 400
    if len(files) > MAX_PHOTOS:
        return jsonify({'error': f'Maximum {MAX_PHOTOS} images allowed'}), 400
    for data in files:
        photos.check(data)
    user_id = int(get_jwt_identity())
    return jsonify({'message': f'{len(files)} images uploaded successfully',
                    'image_urls': [photos.save(data, user_id) for data in files]}), 201
