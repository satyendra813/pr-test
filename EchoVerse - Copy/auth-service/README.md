# EchoVerse Auth Service

This is the authentication service for the EchoVerse platform. It handles user registration, login, and authentication.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the root directory with the following variables:

```
AUTH_PORT=5001
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
```

3. Start the development server:

```bash
npm run dev
```

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/me` - Get current user profile
- `POST /api/auth/forgot-password` - Request password reset
- `GET /api/auth/verify-email/:token` - Verify email

## Integration with Main Backend

The auth service shares the same MongoDB database with the main backend. To use the auth service in the main backend:

1. Update the frontend API calls to point to the auth service (port 5001)
2. Remove the auth-related routes and middleware from the main backend
3. Use the auth service endpoints for all authentication needs

## Error Handling

The API uses standard HTTP status codes and returns errors in the following format:

```json
{
	"error": "Error message"
}
```
