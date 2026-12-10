# Cross-Team Integration Contracts (Sanzhar's Modules)

This document defines the minimal contracts and integration points between Sanzhar's modules (`catalog`, `favorites`, `reviews`, `pricing`, `assistant`) and the other three backend modules so that every team member can integrate without duplicating tables, services, or migrations.

---

## 1. Minimal `listings` Contract (Owner: Amirzhan)

To allow independent development and testing of search, recommendations, ML pricing, and reviews before Amirzhan's owner-wizard and moderation module is merged, this branch introduces a **minimal read-only `listings` module**:

- **Entity:** `src/modules/listings/entities/listing.entity.ts` -> table `listings`
- **Migration:** `src/database/migrations/*-AddListingsContract.ts`
- **Service:** `src/modules/listings/listings.service.ts` (read-only query helpers only; **no** creation, editing, moderation, file upload, or 3D generation business logic)

### How Amirzhan integrates without duplication

1. **Reuse** the existing `listings` table and `Listing` entity (`src/modules/listings/entities/listing.entity.ts`).
2. Add owner/moderation/wizard columns (e.g., `draftStep`, `rejectionReasons`, `moderatorComment`, `ownerContacts`, `mediaIds`, `room3d`) by **extending `Listing` and generating a new additive migration** (`npm run migration:generate -- src/database/migrations/ExtendListingsForOwner`). Never edit the existing migration.
3. Add owner/moderation write methods to `ListingsService` (or a dedicated `OwnerListingsService` / `ModerationService` inside `src/modules/listings/`) while preserving the read-only methods below.

### Agreed `listings` columns & enums

| Column (`snake_case`) | Type                        | Notes                                                                                                       |
| --------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `id`                  | `uuid` PK                   | Inherited from `BaseEntity`                                                                                 |
| `owner_id`            | `uuid` FK -> `users(id)`    | Listing owner                                                                                               |
| `status`              | enum `listing_status`       | `DRAFT`, `MODERATION`, `PUBLISHED`, `REJECTED`, `HIDDEN` (catalog queries filter `status = 'PUBLISHED'`)    |
| `type`                | enum `listing_type`         | `GARAGE`, `BOX`, `PANTRY`, `CONTAINER`, `ROOM`, `BASEMENT`                                                  |
| `title`               | `varchar(160)`              | Public title                                                                                                |
| `description`         | `text`                      | Public description                                                                                          |
| `city`                | `varchar(80)`               | Default `'Almaty'` (normalized city code/name, see `src/modules/catalog/geo/districts.ts`)                  |
| `district`            | `varchar(80)`               | District code (`medeu`, `bostandyk`, `almaly`, `auezov`, `zhetysu`, `turksib`, `alatau`, `nauryzbay`, etc.) |
| `address`             | `varchar(200)`              | Street and building                                                                                         |
| `lat` / `lng`         | `double precision`          | WGS-84 coordinates                                                                                          |
| `area`                | `double precision`          | Area in m^2                                                                                                 |
| `ceiling_height`      | `double precision` nullable | Ceiling height in meters                                                                                    |
| `price_monthly`       | `integer`                   | Monthly rent in KZT                                                                                         |
| `min_term_months`     | `smallint`                  | Minimum rental term in months (default `1`)                                                                 |
| `amenities`           | `text[]`                    | Allowed codes: `heat`, `h24`, `video`, `lift`, `security`, `power`, `dry`, `car`                            |
| `access_type`         | enum `listing_access_type`  | `SELF`, `CALL`                                                                                              |
| `instant_booking`     | `boolean`                   | Default `false`                                                                                             |
| `verified`            | `boolean`                   | Default `false`                                                                                             |
| `cover_url`           | `varchar(500)` nullable     | Cover image URL (temporary until Amirzhan's `MediaService` provides ordered photos)                         |
| `photo_urls`          | `text[]`                    | Ordered photo URLs (fallback until `MediaService` is wired)                                                 |
| `room_3d`             | `jsonb` nullable            | Saved 3D room/fixtures payload `{ room, fixtures, source, version }`                                        |
| `published_at`        | `timestamptz` nullable      | Set when published                                                                                          |

### Read-only methods exported by `ListingsService`

- `createPublishedQuery(alias: string): SelectQueryBuilder<Listing>`
- `findPublishedById(id: string): Promise<Listing | null>`
- `findPublishedByIds(ids: string[]): Promise<Listing[]>`
- `findAllPublished(): Promise<Listing[]>`
- `getPublishedFingerprint(): Promise<{ count: number; fingerprint: string }>`

### Reverse dependency (Amirzhan -> Sanzhar)

- Owner wizard "Apply suggested price" button calls `POST /api/v1/price-estimates` (JWT protected).

---

## 2. Media & 3D Integration Ports (Owner: Amirzhan)

Sanzhar's modules define lightweight DI tokens in `src/modules/catalog/ports/integration.ports.ts`:

- `MEDIA_PORT` (`MediaPort`):
  - `validateOwnedMedia(userId: string, mediaIds: string[], purpose: 'review' | 'assistant'): Promise<string[]>` — validates that `mediaIds` exist and belong to `userId` and returns their URLs.
  - `readMediaBuffers(mediaIds: string[]): Promise<Array<{ id: string; mimeType: string; data: Buffer }>>` — used by `AssistantService` to send item photos to Gemini Vision.
- Default fallback implementation allows `reviews` and `assistant` to work out of the box when `MediaModule` is not yet mounted. Once Amirzhan exports `MediaService`, bind it to `MEDIA_PORT`.

---

## 3. Availability & Rentals Integration Ports (Owner: Adylzhan)

Defined in `src/modules/catalog/ports/integration.ports.ts`:

- `AVAILABILITY_PORT` (`AvailabilityPort`):
  - `getNextFreeDate(listingId: string): Promise<string | null>` — returns ISO date `YYYY-MM-DD` (or `null` if unknown/unavailable) shown in `GET /api/v1/listings/:id`.
- `RENTALS_REVIEW_PORT` (`RentalsReviewPort`):
  - `getRentalForReview(rentalId: string): Promise<RentalForReview | null>` where `RentalForReview = { id: string; listingId: string; tenantId: string; endDate: string; completed: boolean }`.
  - Used by `POST /api/v1/reviews` to verify: rental exists, caller is the tenant, and rental is completed.
  - Note: FK constraint `reviews.rental_id -> rentals.id` will be added in a follow-up migration once Adylzhan merges the `rentals` table.

### Reverse dependency (Adylzhan -> Sanzhar)

- `ReviewsService.findByRentalIds(rentalIds: string[]): Promise<Map<string, { id: string; rating: number }>>` is exported by `ReviewsModule` so Adylzhan's "My Rentals" endpoint can indicate whether a completed rental already has a review.

---

## 4. Users & Auth Integration (Owner: Ramzat)

- `CatalogService` uses the existing exported `UsersService.getById(id)` without modifying `UsersModule` or `AuthModule`.
- Only public owner fields are mapped into `ListingDetailDto.owner`: `{ id, firstName, lastNameInitial, avatarUrl, memberSince, phoneVerified }`. Sensitive fields (`email`, `phone`, `passwordHash`) are never returned.
- Public catalog endpoints (`GET /api/v1/listings`, `GET /api/v1/listings/:id`) remain `@Public()` and attach a module-local `OptionalJwtGuard` (`src/modules/catalog/guards/optional-jwt.guard.ts`) so `src/common/guards/jwt-auth.guard.ts` is not modified. When a valid `Authorization: Bearer <token>` is present, `isFavorite` and `sort=for_you` are populated automatically.
- After login, the frontend should call `POST /api/v1/me/favorites/import` with guest `listingIds` stored in `localStorage`.

---

## 5. Public API Summary (Sanzhar)

All routes are prefixed with `/api/v1`:

| Method   | Path                          | Auth                  | Purpose                                                                                                          |
| -------- | ----------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/listings`                   | Public + Optional JWT | Search, filter, geo distance, `need` ("what to store"), `bbox`, pagination, `for_you`, empty-state `suggestions` |
| `GET`    | `/listings/map`               | Public                | Lightweight map pins (`id, lat, lng, price, type`) for current filters + `bbox` (limit 500)                      |
| `GET`    | `/listings/facets`            | Public                | Counts by `type` and `total` for a city (home widgets & map)                                                     |
| `GET`    | `/listings/:id`               | Public + Optional JWT | Full public card: listing, photos, 3D, public owner, stats, ML price estimate, `availableFrom`, `isFavorite`     |
| `GET`    | `/listings/:id/similar`       | Public                | 4 similar listings (cosine similarity + `matchPct`)                                                              |
| `GET`    | `/listings/:id/reviews`       | Public                | Paginated listing reviews                                                                                        |
| `POST`   | `/reviews`                    | JWT                   | Create one review for a completed rental (1..5 stars, tags, text, up to 3 photos)                                |
| `GET`    | `/me/favorites`               | JWT                   | Paginated favorite listing cards                                                                                 |
| `GET`    | `/me/favorites/ids`           | JWT                   | Array of favorite listing IDs                                                                                    |
| `PUT`    | `/me/favorites/:listingId`    | JWT                   | Idempotent add to favorites (`204`)                                                                              |
| `DELETE` | `/me/favorites/:listingId`    | JWT                   | Idempotent remove from favorites (`204`)                                                                         |
| `POST`   | `/me/favorites/import`        | JWT                   | Merge guest favorites on login                                                                                   |
| `POST`   | `/price-estimates`            | JWT                   | Server-side Ridge price estimate (`price, low, high, modelVersion, mae, r2, sampleSize`)                         |
| `POST`   | `/admin/price-models/retrain` | JWT + `ADMIN`         | Force Ridge model retrain                                                                                        |
| `POST`   | `/assistant`                  | JWT + 10/min throttle | AI item parsing, optional photo vision, Nominatim geocoding, radius search with widening, local fallback         |
