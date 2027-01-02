import os
import sys
# DON'T CHANGE THIS !!!
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from sqlalchemy import text
from flask import Flask, send_from_directory, jsonify, request
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address

from contextlib import contextmanager
from datetime import timedelta
from werkzeug.middleware.proxy_fix import ProxyFix

from src.models.user import db, User
from src.models.equipment import Equipment
from src.models.booking import Booking
from src.models.payment import Payment
from src.models.message import Message
from src.models.identity_verification import IdentityVerification
from src.models.review import Review
from src.models.renter_review import RenterReview
from src.models.condition_photo import ConditionPhoto
from src.models.boost_purchase import BoostPurchase

from src.routes.auth import auth_bp
from src.routes.equipment import equipment_bp
from src.routes.bookings import bookings_bp
from src.routes.messages import messages_bp
from src.routes.upload import upload_bp
from src.routes.verification import verification_bp
from src.routes.identity_verification import identity_verification_bp
from src.routes.reviews import reviews_bp
from src.routes.availability import availability_bp
from src.routes.dashboard import dashboard_bp
from src.routes.admin import admin_bp
from src.routes.admin_moderation import admin_mod_bp
from src.routes.subscription import subscription_bp
from src.routes.boost import boost_bp
from src.routes.user import user_bp
from src.routes.reports import reports_bp
from src.routes.agreements import agreements_bp
from src.routes.stripe_connect import stripe_connect_bp
from src import photos

app = Flask(__name__, static_folder=os.path.join(os.path.dirname(__file__), 'static'))
# Railway's proxy sits in front of the app and sets these headers
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)


def require_secret(name):
    """Read a signing key. Only local development (no DATABASE_URL) may go without one."""
    value = os.environ.get(name)
    if value:
        return value
    if os.environ.get('DATABASE_URL'):
        raise RuntimeError(f'{name} is not set. Add it to the service variables before starting the server.')
    return 'local-development-only-not-a-secret'


app.config['MAX_CONTENT_LENGTH'] = 30 * 1024 * 1024  # five photos
app.config['SECRET_KEY'] = require_secret('SECRET_KEY')
app.config['JWT_SECRET_KEY'] = require_secret('JWT_SECRET_KEY')
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(days=30)

if os.environ.get('DATABASE_URL') and not photos.bucket():
    print('WARNING: PHOTO_BUCKET is not set. Uploaded photos will be lost when this server is replaced.')

# Enable CORS for all routes
CORS(app, resources={
    r"/api/*": {
        "origins": [
            "https://the-wild-share-frontend.vercel.app",
            "https://wild-share-rental.netlify.app",
            "https://thewildshare.com",
            "https://www.thewildshare.com",
            "http://localhost:5173",
            "http://localhost:3000"
        ],
        "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization"],
        "supports_credentials": True
    }
})

# Initialize extensions
jwt = JWTManager(app)


@jwt.token_in_blocklist_loader
def account_is_closed(_header, payload):
    """Sign-ins last 30 days, so a ban or deletion has to end them too"""
    user = db.session.get(User, int(payload['sub']))
    return user is None or bool(user.is_banned or user.deleted_at)


limiter = Limiter(
    app=app,
    key_func=get_remote_address,
    # Website traffic arrives through Netlify, so many visitors can share one address
    default_limits=["300 per minute"],
    storage_uri="memory://"
)

# Database configuration
# Use PostgreSQL from Railway or fallback to SQLite for local development
database_url = os.environ.get('DATABASE_URL')
if database_url:
    # Railway PostgreSQL - convert postgres:// to postgresql://
    if database_url.startswith('postgres://'):
        database_url = database_url.replace('postgres://', 'postgresql://', 1)
    app.config['SQLALCHEMY_DATABASE_URI'] = database_url
else:
    # Local development fallback to SQLite
    db_path = os.path.join(os.path.dirname(__file__), 'app.db')
    app.config['SQLALCHEMY_DATABASE_URI'] = f"sqlite:///{db_path}"

app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db.init_app(app)

@contextmanager
def one_at_a_time():
    """The server starts as several processes, and only one may set up the database at a time"""
    if db.engine.dialect.name != 'postgresql':
        yield
        return
    with db.engine.connect() as connection:
        connection.execute(text('SELECT pg_advisory_lock(4711)'))
        try:
            yield
        finally:
            connection.execute(text('SELECT pg_advisory_unlock(4711)'))


# Create database tables
with app.app_context(), one_at_a_time():
    try:
        db.create_all()
        print("Database tables ready!")
    except Exception as e:
        print(f"Database initialization note: {e}")
        print("Tables may already exist, continuing...")
    
    # Run automatic migrations
    try:
        from src.migrations import run_migrations
        run_migrations(app)
    except Exception as e:
        print(f"Migration runner note: {e}")

# Register API blueprints FIRST (so they take priority)
app.register_blueprint(auth_bp, url_prefix='/api/auth')
app.register_blueprint(messages_bp, url_prefix='/api')


def account_key():
    """Limit sign-in attempts per account, since visitors can share an address"""
    data = request.get_json(silent=True)
    email = data.get('email') if isinstance(data, dict) else None
    return str(email).strip().lower() if email else get_remote_address()


def session_key():
    """One limit per signed-in person"""
    return request.headers.get('Authorization') or get_remote_address()


app.register_blueprint(equipment_bp, url_prefix='/api')
app.register_blueprint(user_bp, url_prefix='/api')
app.register_blueprint(reports_bp, url_prefix='/api')
app.register_blueprint(agreements_bp, url_prefix='/api')
app.register_blueprint(bookings_bp, url_prefix='/api')
app.register_blueprint(upload_bp, url_prefix='/api')
app.register_blueprint(verification_bp, url_prefix='/api')
app.register_blueprint(identity_verification_bp, url_prefix='/api')
app.register_blueprint(reviews_bp, url_prefix='/api')
app.register_blueprint(availability_bp, url_prefix='/api')
app.register_blueprint(dashboard_bp, url_prefix='/api')
app.register_blueprint(admin_bp, url_prefix='/api')
app.register_blueprint(admin_mod_bp, url_prefix='/api')
app.register_blueprint(subscription_bp, url_prefix='/api/subscription')
app.register_blueprint(boost_bp, url_prefix='/api/boost')
app.register_blueprint(stripe_connect_bp, url_prefix='/api/stripe')

for endpoint, limit, key in [
    ('auth.login', '10 per minute', account_key),
    ('auth.request_password_reset', '5 per hour', account_key),
    ('auth.reset_password', '30 per minute', get_remote_address),
    ('auth.register', '60 per hour', get_remote_address),
    ('messages.send_message', '30 per minute', session_key),
    ('upload.upload_image', '60 per hour', session_key),
    ('upload.upload_multiple_images', '60 per hour', session_key),
]:
    app.view_functions[endpoint] = limiter.limit(limit, key_func=key)(app.view_functions[endpoint])

# Serve static assets (CSS, JS, images)
@app.route('/assets/<path:path>')
def serve_assets(path):
    response = send_from_directory(os.path.join(app.static_folder, 'assets'), path)
    response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response

# Serve uploaded images. One page shows dozens, and many visitors share an address, so they don't count as requests.
@app.route('/uploads/<path:filename>')
@limiter.exempt
def serve_uploads(filename):
    return photos.send(filename)

# Health check endpoint
@app.route('/health')
def health():
    return jsonify({"status": "ok", "message": "The Wild Share API is running"})

# Serve frontend - DISABLED because frontend is hosted on Netlify
# The backend only serves API endpoints
# @app.route('/', defaults={'path': ''})
# @app.route('/<path:path>')
# def serve(path):
#     # Frontend is on Netlify, backend only serves API
#     pass


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)

# Force rebuild Thu Oct 23 16:42:10 EDT 2025
# Admin moderation endpoints active
# Force redeploy Wed Oct 29 10:42:51 EDT 2025
# Force rebuild Sun Nov  2 19:51:06 EST 2025
