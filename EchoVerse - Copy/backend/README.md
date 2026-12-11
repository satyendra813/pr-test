# EchoVerse Backend

This is the backend server for the EchoVerse story sharing platform. It provides APIs for managing stories, tags, and user interactions.

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the root directory with the following variables:

```
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
```

3. Start the development server:

```bash
npm run dev
```

## API Endpoints

### Stories

- `GET /api/stories` - Get all stories
- `GET /api/stories/:id` - Get a specific story
- `POST /api/stories` - Create a new story
- `PUT /api/stories/:id` - Update a story
- `DELETE /api/stories/:id` - Delete a story
- `GET /api/stories/tag/:tag` - Get stories by tag
- `GET /api/stories/user/:userId` - Get stories by user
- `POST /api/stories/:id/like` - Like a story
- `POST /api/stories/:id/comment` - Add a comment to a story

### Tags

- `GET /api/tags` - Get all tags
- `POST /api/tags` - Create a new tag
- `GET /api/tags/popular` - Get popular tags

## Authentication

All protected routes require a valid JWT token in the Authorization header:

```
Authorization: Bearer <token>
```

## Error Handling

The API uses standard HTTP status codes and returns errors in the following format:

```json
{
	"error": "Error message"
}
```

## Development

- The server uses Express.js as the web framework
- MongoDB is used as the database with Mongoose ODM
- JWT is used for authentication
- CORS is enabled for cross-origin requests
- Morgan is used for request logging
