# Identity, Roles, Authorization, Persistence Refactor

## Summary

The backend now uses MongoDB `User._id` as the primary user identity. The old custom `userId` pattern is no longer used in active auth, controller, route, model, or service code.

## User Identity

- `User` no longer stores a custom `userId`.
- `User.passwordHash` stores the bcrypt hash. Plain passwords are never persisted.
- `User.role` supports `user`, `premium_user`, and `admin`.
- `User.isActive` controls whether a stored account can authenticate.
- JWT access tokens now store the Mongo user id in `sub`.
- JWT access tokens include a random `jti` so refresh cannot recreate an identical token that is immediately blocked by the old-token blacklist.

Impact:

- Existing mock users cannot be used for login.
- Clients should register or seed real MongoDB users.
- Old tokens with `userId` payload are invalid.

## Authentication

Protected requests are authenticated by:

1. Reading a token from `Authorization: Bearer <token>` or cookies named `accessToken`/`token`.
2. Verifying the JWT.
3. Reading `sub` from the token.
4. Loading `User.findById(sub)` from MongoDB.
5. Rejecting missing or inactive users.
6. Attaching this shape to `req.user`:

```js
{
  _id,
  name,
  email,
  phone,
  role,
  preferences,
  isActive
}
```

Role is loaded from the database on every protected request, so role changes are honored without trusting stale token claims.

## Authorization

`src/middlewares/authorization.middleware.js` exports:

```js
authorizeRoles("admin")
authorizeRoles("premium_user", "admin")
authorizeRoles("user", "premium_user", "admin")
```

Current route policy:

- Public: `POST /api/auth/register`, `POST /api/auth/login`.
- Authenticated: `POST /api/auth/logout`, `POST /api/auth/refresh`, `GET /api/auth/personal_code`.
- App users: recommendation, feedback, safety, heartbeat, and profile routes allow `user`, `premium_user`, and `admin`.
- Admin routes under `/api/admin` require `admin`.

## Persisted User-Owned Data

Feedback:

- New model: `src/models/feedback.model.js`.
- Stores `user: ObjectId ref User`.
- Validates `placeId`, `rating`, `clicked`, and `visitedDuration`.
- Preserves the existing one-feedback-per-place-per-day rule through MongoDB queries.

Heartbeat:

- `Heartbeat.user` is now `ObjectId ref User`.
- Stats/history/clear query MongoDB by `user: req.user._id`.
- `POST /api/safety/heartbeat` writes to MongoDB.

SOS:

- `SOS.user` is now `ObjectId ref User`.
- `emergencyType`, `severity`, `description`, `location`, `emergencyContacts`, and `status` are persisted.
- Status/cancel routes use the SOS document `_id`.
- Admin can read/cancel any SOS. Normal users can only read/cancel their own SOS.

## Operational Notes

- MongoDB is now required for authenticated and user-owned data APIs.
- The app still starts if MongoDB is unavailable, but database-backed routes will fail until the DB connection is available.
- No refresh-token rotation, permission matrix, admin dashboard, Redis rate limiting, migration script, or new ML/recommendation behavior was added in this refactor.
