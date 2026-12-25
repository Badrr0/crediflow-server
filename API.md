# CrediFlow API Documentation

## Base URL
http://localhost:5000

## Authentication
- JWT token (7 days)
- Header: `Authorization: Bearer <token>`

## Endpoints

### 1. Health Check - GET /
Response 200:
{
  "name": "CrediFlow API",
  "status": "success"
}

### 2. Register - POST /api/auth/register
Body: name, email, password, workspaceName
Response 201: user + workspace + token
Errors: 400 (validation), 409 (email exists)

### 3. Login - POST /api/auth/login
Body: email, password, workspaceId
Response 200: user + workspace + token
Errors: 400, 401 (wrong credentials)

### 4. Get Me - GET /api/auth/me (Protected)
Header: Authorization: Bearer <token>
Response 200: user + workspace
Errors: 401 (no/invalid token)

## Status Codes
- 200 OK
- 201 Created
- 400 Bad Request
- 401 Unauthorized
- 409 Conflict
- 500 Server Error

## JWT Payload
{ userId, workspaceId, iat, exp }
