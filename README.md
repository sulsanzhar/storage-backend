# Storage Spaces API

Backend for Storage Spaces — a peer-to-peer platform for renting private storage space
(garage, basement, spare room, pantry, warehouse). Think Airbnb, but for storing things.

Diploma project, IITU. The web frontend lives in a separate repository (`storage-web`).

## Tech stack

- Node.js 22.18+ (see `.nvmrc`), NestJS 11, TypeScript
- PostgreSQL 17, TypeORM
- JWT access tokens + rotating refresh tokens, argon2 password hashing
- Swagger / OpenAPI, Pino logging, rate limiting, Helmet
- Jest, ESLint, Prettier, Husky + lint-staged
- Docker Compose for local infrastructure (PostgreSQL, MinIO)

## Getting started

Requires Node.js and Docker (Docker Desktop or OrbStack).

```bash
npm install
cp .env.example .env
npm run db:up               # start PostgreSQL and MinIO
npm run migration:run       # apply migrations
npm run seed                # optional: test accounts
npm run start:dev
```

- API: <http://localhost:4000/api/v1>
- Swagger UI: <http://localhost:4000/docs> (disabled in production)
- Health check: <http://localhost:4000/health>
- MinIO console: <http://localhost:9001> (`storage` / `storage-secret`)

Seeded accounts (password `Password123!`): `admin@storage.local` (admin), `user@storage.local`.

## Scripts

| Command                                                        | Description                               |
| -------------------------------------------------------------- | ----------------------------------------- |
| `npm run start:dev`                                            | Start in watch mode                       |
| `npm run build`                                                | Compile to `dist/`                        |
| `npm run start:prod`                                           | Run the compiled build                    |
| `npm run lint`                                                 | ESLint                                    |
| `npm run typecheck`                                            | TypeScript check without emitting         |
| `npm run format`                                               | Format with Prettier                      |
| `npm test`                                                     | Unit tests                                |
| `npm run test:e2e`                                             | HTTP tests in a disposable local database |
| `npm run db:up` / `db:down`                                    | Start / stop local PostgreSQL and MinIO   |
| `npm run migration:generate -- src/database/migrations/<Name>` | Generate a migration from entity changes  |
| `npm run migration:run`                                        | Apply pending migrations                  |
| `npm run migration:revert`                                     | Roll back the last migration              |
| `npm run migration:show`                                       | List migrations and their status          |
| `npm run seed`                                                 | Insert test data                          |

After `git init`, run `npm run prepare` once to install the pre-commit hook.

## Working with the database

The schema is described by entity classes (`src/modules/*/entities/*.entity.ts`).
`synchronize` is disabled, so the database changes only through migrations:

1. Add or change an entity.
2. `npm run migration:generate -- src/database/migrations/AddListings`
3. Review the generated SQL in `src/database/migrations/`.
4. `npm run migration:run`
5. Commit the entity and the migration together.

## Project structure

```
src/
  main.ts             Bootstrap: security headers, CORS, Swagger
  app.setup.ts        Validation, versioning, route prefix (shared with e2e tests)
  app.module.ts       Root module, global guards and exception filter
  config/             Environment variables validated with zod
  common/             Errors, guards, decorators, pagination
  database/
    base.entity.ts    id, created_at, updated_at for every table
    data-source.ts    Connection used by the migration CLI and seeds
    migrations/       SQL migrations (committed)
    seeds/            Local test data
  modules/
    health/           GET /health
    auth/             Register, login, refresh, logout; RefreshToken entity
    users/            Current user profile; User entity
test/                 HTTP (e2e) tests
```

## API overview

| Method | Path                    | Auth   | Description                       |
| ------ | ----------------------- | ------ | --------------------------------- |
| GET    | `/health`               | public | Service and database status       |
| POST   | `/api/v1/auth/register` | public | Create an account, returns tokens |
| POST   | `/api/v1/auth/login`    | public | Returns tokens                    |
| POST   | `/api/v1/auth/refresh`  | public | Exchange a refresh token          |
| POST   | `/api/v1/auth/logout`   | public | Revoke a refresh token            |
| GET    | `/api/v1/users/me`      | JWT    | Current user                      |
| PATCH  | `/api/v1/users/me`      | JWT    | Update profile                    |

Send the access token as `Authorization: Bearer <token>`. Access tokens live 15 minutes; refresh
tokens live 30 days and are single-use — each refresh returns a new pair. Reusing an old refresh
token revokes all of the user's sessions.

### Error format

Every error has the same shape. `code` is stable and meant for the frontend to translate.

```json
{
  "statusCode": 400,
  "code": "VALIDATION_FAILED",
  "message": "Validation failed",
  "details": [{ "field": "email", "messages": ["email must be an email"] }],
  "path": "/api/v1/auth/register",
  "timestamp": "2026-10-03T12:00:00.000Z"
}
```

All codes are listed in `src/common/errors/error-code.ts`.

## Roadmap

The API includes owner listings, media uploads, moderation, bookings, rentals,
reviews, favorites, messaging, notifications and the AI assistant.

Planned infrastructure, added when a feature needs it: S3 uploads (MinIO), Redis + BullMQ for
background jobs, Socket.IO for chat, a real payment provider, a production Dockerfile and CI.

Project rules for contributors are in [`AGENTS.md`](AGENTS.md).

## Isolated integration tests

Run `npm run test:e2e` with TEST_DATABASE_URL set to a local PostgreSQL connection
whose role can connect to postgres and create databases. Otherwise the runner
uses local DATABASE_URL connection details. Tests run against a fresh database
that the runner drops on completion. Uploaded test files use a temporary path.

## Booking and payment rules

A pending request holds dates for 24 hours. After approval, the tenant has 15
minutes to pay. Instant bookings start the payment window at creation.
Renewals create a separate booking and require payment. Automatic renewal
and live payment processing are disabled. DEMO_PAYMENTS_ENABLED defaults to
false and is allowed only outside production with sandbox providers.

The glob and minimatch overrides cover the CLI and test dependencies.
Recheck these pins after upgrading Jest and the Nest CLI.
