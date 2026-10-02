# Project rules

## Stack

NestJS 11, TypeScript (strict), PostgreSQL, TypeORM 1.x.

## Language

Code, identifiers, comments, documentation, commit messages, error messages, and test names are written in English.

The API never returns translated text for the UI. Every error carries a stable `code` from
`src/common/errors/error-code.ts`; the frontend translates codes.

## TypeScript

- `strict` and `noUncheckedIndexedAccess` are enabled.
- Do not use `any`, `@ts-ignore`, or `@ts-expect-error`.
- Use `import type` for interfaces and types. Classes injected through a constructor must be
  imported as values, otherwise Nest dependency injection breaks.

## Code comments

Write comments only when they explain a non-obvious reason, workaround, or constraint.

## Structure

```
src/
  config/       Environment schema (zod). Add every new env variable here and to .env.example.
  common/       Cross-cutting code only: errors, guards, decorators, shared DTOs. No business logic.
  database/     TypeORM connection, BaseEntity, migrations, seeds.
  modules/      One folder per domain.
```

A module contains:

- `<name>.module.ts`
- `<name>.controller.ts` — HTTP only: parse input, call the service, map to a response DTO
- `<name>.service.ts` — business logic and database access
- `entities/` — TypeORM entities (`<name>.entity.ts`), extending `BaseEntity`
- `enums/` — enums used by entities and DTOs
- `dto/` — request DTOs (class-validator) and response DTOs
- `<name>.service.spec.ts` — unit tests for the service

A module registers only its own entities with `TypeOrmModule.forFeature([...])` and injects
repositories with `@InjectRepository(Entity)`. Other modules use its exported service, not its
repository (e.g. bookings call `ListingsService`, not the `Listing` repository).

## API conventions

- Routes are prefixed with `/api/v1`. `/health` is unversioned.
- Every route requires a JWT. Mark public routes with `@Public()`, admin routes with `@Roles(UserRole.ADMIN)`.
- Get the caller with `@CurrentUser() user: AuthUser`.
- Never return entities directly. Map them to a response DTO so fields like `passwordHash` never leak.
- Throw `AppException` with an `ErrorCode`, not plain Nest exceptions. Add new codes to `ErrorCode`.
- Lists accept `PaginationQueryDto` and return `Paginated<T>` (`{ items, meta }`).
- Request DTO files end with `.dto.ts` so the Swagger plugin documents them automatically.

## Database

- `synchronize` is always off. The schema changes only through migrations.
- After changing an entity, run `npm run migration:generate -- src/database/migrations/<ChangeName>`,
  review the generated SQL, then `npm run migration:run`.
- Commit migrations. Never edit a migration that is already merged; add a new one.
- Tables and columns use `snake_case` (`@Entity("users")`, `@Column({ name: "first_name" })`);
  entity classes and properties use `PascalCase` / `camelCase`.
- Nullable columns are typed as `T | null` and always declare an explicit `type`.
