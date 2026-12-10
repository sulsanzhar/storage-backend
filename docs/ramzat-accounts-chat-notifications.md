# Accounts, Chats & Notifications Module (Ramzat)

This document describes the NestJS implementation of Ramzat's backend scope in `storage-backend`: authentication & sessions, user profile & permissions, real-time chats with private attachments, notifications with channel matrix, and the idempotent domain event bus.

## 1. Local Setup & Running

```bash
npm install
npm run db:up
npm run migration:run
npm run seed
npm run start:dev
```

- Swagger UI: `http://localhost:4000/docs`
- API prefix: `/api/v1` (except `GET /health`)
- Environment variables added to `.env.example` and validated in `src/config/env.ts`:
  - `TEST_PROVIDERS_MODE=sandbox` (`sandbox` | `production`)
  - `UPLOAD_DIR=./uploads`

## 2. Test Accounts (`npm run seed`, password: `Password123!`)

| Role      | Email                     | Phone          | System Role |
| --------- | ------------------------- | -------------- | ----------- |
| Admin     | `admin@storage.local`     | `+77009990000` | `ADMIN`     |
| Renter    | `user@storage.local`      | `+77012345678` | `USER`      |
| Owner     | `owner@storage.local`     | `+77015555678` | `USER`      |
| Moderator | `moderator@storage.local` | `+77001112233` | `MODERATOR` |
| Support   | `support@storage.local`   | `+77000000001` | `SUPPORT`   |

## 3. API Endpoints (`/api/v1`)

### Auth & Sessions

- `POST /auth/register` — email + password registration (existing)
- `POST /auth/register-phone` — phone + password + `termsAccepted` registration
- `POST /auth/login` — email + password login (existing)
- `POST /auth/login-phone` — phone + password login
- `POST /auth/sms/request` — request SMS OTP (`LOGIN` | `PASSWORD_RESET`) with 30s cooldown and `simulateError` sandbox toggle
- `POST /auth/sms/verify` — verify 4-digit SMS OTP (max 5 attempts)
- `POST /auth/password/reset-confirm` — reset password via `PASSWORD_RESET` OTP and revoke all prior sessions
- `POST /auth/social/google` | `/apple` | `/telegram` — separate sandbox OAuth scenarios with `simulateError` support
- `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`
- `GET /me/sessions` — list active sessions with device/browser info and `current` flag
- `DELETE /me/sessions/:sessionId` — revoke selected session (immediately invalidates its JWT `sid` and closes SSE stream)
- `DELETE /me/sessions` — revoke all other sessions

### Profile & Permissions

- `GET /me`, `PATCH /me` (and existing `GET/PATCH /users/me`)
- `POST /me/avatar`, `DELETE /me/avatar` — JPG/PNG up to 5 MB
- `POST /me/phone/request-change`, `POST /me/phone/confirm-change` — SMS-verified phone update
- `PATCH /me/password` — change password
- `DELETE /me` — checks active/upcoming rentals via `ACCOUNT_RENTALS_PORT` before soft-deleting account and revoking sessions
- `GET /users/:id/public` (`@Public`) — public profile without sensitive fields

### Chats, Private Media & Realtime

- `GET /chats?tab=all|unread|archive&q=` — list chats and `unreadTotal`
- `POST /chats` — open/resume listing/booking chat or `SUPPORT` chat
- `GET /chats/:id` — participant-only (`403 CHAT_FORBIDDEN` for outsiders)
- `POST /chats/:id/messages` — text and/or multipart file up to 20 MB
- `POST /chats/:id/read` — mark read and broadcast `chat:read`
- `POST /chats/:id/typing` — broadcast `chat:typing` to chat peers
- `PATCH /chats/:id/draft`, `PATCH /chats/:id/archive`, `DELETE /chats/:id` (delete for self), `POST /chats/:id/report`
- `POST /media`, `GET /media/:id` — public avatars, participant-only private chat attachments (`403 MEDIA_FORBIDDEN` for outsiders)
- `GET /realtime/stream` (`@Sse`, JWT) — live stream of `chat:message`, `chat:read`, `chat:typing`, `notification:*`, `session:revoked`

### Notifications & Domain Event Bus

- `GET /notifications?tab=all|unread|rentals|listings|messages` — paginated list + shared `unreadCount`
- `PATCH /notifications/:id/read`, `POST /notifications/read-all`
- `GET /me/notification-settings`, `PUT /me/notification-settings` — Push/Telegram/SMS/Email matrix + Telegram link
- `POST /events` (and injectable `NotificationsService.emitDomainEvent`) — idempotent cross-module event ingestion by `eventId`
