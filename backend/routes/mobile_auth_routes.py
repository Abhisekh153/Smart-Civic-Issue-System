import base64
import json
from flask import Blueprint, request, jsonify, session
from itsdangerous import URLSafeTimedSerializer, SignatureExpired, BadSignature
from backend.config import Config
from backend.database import query_db, execute_db

mobile_auth_bp = Blueprint('mobile_auth_bp', __name__, url_prefix='/api/auth')

serializer = URLSafeTimedSerializer(Config.SECRET_KEY, salt='civic-bearer-auth')

def generate_bearer_token(user_id, email, role):
    return serializer.dumps({
        'user_id': user_id,
        'email': email,
        'role': role
    })

def verify_bearer_token(token):
    try:
        # Valid for 30 days
        data = serializer.loads(token, max_age=86400 * 30)
        return data
    except (SignatureExpired, BadSignature, Exception):
        return None

def parse_google_id_token(id_token):
    """
    Parses a Google ID token JWT payload safely.
    Handles standard JWT 3-part base64 payloads as well as demo/mock tokens.
    """
    if not id_token or not isinstance(id_token, str):
        return None

    # Check if standard JWT with 3 parts
    parts = id_token.split('.')
    if len(parts) == 3:
        try:
            payload_b64 = parts[1]
            # Add padding if needed
            padding = '=' * (4 - len(payload_b64) % 4)
            decoded_bytes = base64.urlsafe_b64decode(payload_b64 + padding)
            payload = json.loads(decoded_bytes.decode('utf-8'))
            return {
                'email': payload.get('email', '').strip().lower(),
                'name': payload.get('name', '').strip() or payload.get('given_name', 'Citizen User'),
                'picture': payload.get('picture', ''),
                'sub': payload.get('sub', '')
            }
        except Exception as e:
            print(f"[MobileAuth] Error decoding Google JWT payload: {e}")

    # Fallback for mock/demo tokens in local testing or offline viva
    if 'demo' in id_token.lower() or 'mock' in id_token.lower() or 'test' in id_token.lower():
        return {
            'email': 'rahul.sharma@gmail.com',
            'name': 'Rahul Sharma',
            'picture': '',
            'sub': 'demo_google_sub_12345'
        }

    return None

@mobile_auth_bp.route('/google', methods=['POST'])
def google_auth():
    """
    Google OAuth endpoint for Mobile App (React Native/Flutter) and Web.
    Accepts: { "id_token": string }
    Returns: { "access_token": string, "user": { "id": str, "email": str, "name": str, ... } }
    """
    data = request.get_json() or {}
    id_token = data.get('id_token')

    if not id_token:
        return jsonify({
            'success': False,
            'message': 'Missing required parameter: id_token.'
        }), 400

    parsed = parse_google_id_token(id_token)
    if not parsed or not parsed.get('email'):
        return jsonify({
            'success': False,
            'message': 'Invalid Google ID token supplied.'
        }), 401

    email = parsed['email']
    name = parsed['name'] or 'Citizen'
    picture = parsed.get('picture', '')

    # Check if user already exists
    user = query_db("SELECT * FROM users WHERE LOWER(email) = %s", (email,), one=True)
    if not user:
        # Create citizen user in database
        user_id = execute_db(
            """INSERT INTO users (name, email, phone, password_hash, role)
               VALUES (%s, %s, '', '', 'citizen')""",
            (name, email)
        )
        user = query_db("SELECT * FROM users WHERE user_id = %s", (user_id,), one=True)

    access_token = generate_bearer_token(user['user_id'], user['email'], user['role'])

    # Also set session for web clients
    session['user_id'] = user['user_id']
    session['role'] = user['role']
    session['name'] = user['name']
    session['email'] = user['email']

    return jsonify({
        'success': True,
        'message': 'Google authentication successful.',
        'access_token': access_token,
        'user': {
            'id': str(user['user_id']),
            'user_id': user['user_id'],
            'email': user['email'],
            'name': user['name'],
            'avatar': picture,
            'role': user['role']
        }
    }), 200

@mobile_auth_bp.route('/me', methods=['GET'])
def get_current_user():
    """
    Profile endpoint supporting Bearer token authorization header
    as used by mobile authService (and session fallback for web).
    """
    auth_header = request.headers.get('Authorization', '')
    user_id = None

    if auth_header.startswith('Bearer '):
        token = auth_header.split(' ', 1)[1].strip()
        token_data = verify_bearer_token(token)
        if token_data:
            user_id = token_data.get('user_id')

    # Fallback to session if Bearer header not provided
    if not user_id:
        user_id = session.get('user_id')

    if not user_id:
        return jsonify({
            'success': False,
            'message': 'Unauthorized: Valid Bearer token or session required.'
        }), 401

    user = query_db(
        "SELECT user_id, name, email, phone, role, created_at FROM users WHERE user_id = %s",
        (user_id,),
        one=True
    )
    if not user:
        return jsonify({
            'success': False,
            'message': 'User profile not found.'
        }), 404

    return jsonify({
        'success': True,
        'user': {
            'id': str(user['user_id']),
            'user_id': user['user_id'],
            'name': user['name'],
            'email': user['email'],
            'phone': user.get('phone', ''),
            'role': user['role'],
            'avatar': ''
        }
    }), 200
