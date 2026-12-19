# AI AGENT INSTRUCTIONS - Primebrick Backend

## Documentation is the contract — code is the proof

- Docs (AGENTS.md, .devin/rules/, docs/ai/, docs/dev-guide/, docs/user-guide/)
  are the source of truth for HOW things work. Source code is NEVER
  documentation: pages are composed dynamically (mountPage, remote chunks,
  layout.sections, runtime wiring) — reading a +page.svelte alone tells you
  little about what actually renders.
- Need to know how to do something (tests, auth, dev servers, conventions)?
  Find it in the doc FIRST. Read code only as the "prova del 9" — to verify
  the code behaves as the doc says. Never the reverse.
- Doc and code disagree? Report the discrepancy — the doc is probably stale.
  Do NOT fix docs silently and do NOT create new files in .devin/rules/,
  docs/, or AGENTS.md on your own initiative: propose the text, write only
  after approval.
- Before claiming "a doc is missing", check the indexes:
  docs/ai/README.md, .devin/rules/, docs/dev-guide/_order.json.
  The missing doc is usually a doc you haven't read.

## ⚠️ COMMIT CADENCE — every change turn commits

**A turn that modifies source files ENDS with a commit** — the user has
authorized this cadence as a standing rule. Do not accumulate uncommitted
work and do not wait for per-commit permission.

- Before every commit run the relevant checks: **type check** AND
  **E2E / runtime verification** of the changed path.
- **A green type check alone is NEVER "verified"** — it only proves the
  code compiles. Empirical verification = run the thing and look at the
  output (screenshot for UI, HTTP response for endpoints, query for data).
- See [docs/ai/commit-verification.md](./docs/ai/commit-verification.md)
  for the full contract, and [docs/gitflow.md](./docs/gitflow.md) for
  GitFlow commit rules.


## Repository overview

Independent Git repository containing the Primebrick API, database, and endpoints.

**Documentation language:** All `*.md` files must use **English** for team-facing prose.

**Mandatory infrastructure:** PostgreSQL® (database), Redis™ (cache + WebAuthn session
relay + presence), NATS™ (service registry + collaboration), Casdoor™ (IDP). The
`/api/v1/health` endpoint returns 503 when ANY of these are down. Redis-dependent
endpoints (e.g. WebAuthn passkey signin) return `503 + REDIS_UNAVAILABLE` when Redis
is unavailable.

## CI / Deployment

**This repo has NO auto-deploy CI. Deployment follows GitFlow.**

Pushing to `develop` or feature branches is fine for development, but deployment
only happens when a release branch is created, closed, and merged to `main` with
a version tag. There is no CI pipeline that auto-deploys on push.

### Primebrick CI/Deployment overview (all repos)

| Repo | CI/Deployment | Process to deploy |
|------|--------------|-------------------|
| **primebrick-v3-backend** (this repo) | No auto-deploy CI | GitFlow: create release branch → close → merge to `main` + tag |
| **primebrick-v3-frontend** (FE) | No auto-deploy CI | GitFlow: create release branch → close → merge to `main` + tag |
| **primebrick-v3-microservices** (US) | No auto-deploy CI | GitFlow: create release branch → close → merge to `main` + tag |
| **primebrick-v3-sdk** (SDK) | GitHub™ Actions | GitFlow: create release → close → merge to `main` + tag → CI publishes to npm |
| **primebrick-v3-dal** (DAL) | GitHub™ Actions | GitFlow: create release → close → merge to `main` + tag → CI publishes to npm |
| **primebrick-v3-docs** | Cloudflare® Worker CI | Push to `main` — auto-deploys |
| **primebrick-v3-website** | Cloudflare® Worker CI | Push to `main` — auto-deploys |

### Docker image build (pnpm deploy)

The backend deploys as a self-contained image built over a `pnpm deploy` artifact:

```bash
pnpm deploy                             # = node scripts/deploy.mjs
docker build -f primebrick-be-v3/Dockerfile <primebrick>/temp/deploy-out/be
```

`scripts/deploy.mjs` builds the package, runs `pnpm deploy --prod` with
workspace-package injection, and pins `workspace:*` specifiers to real versions
in the emitted `package.json`. The image copies only `package.json`, vendored
`node_modules`, `dist`, `db-meta`, `scripts`, `docs` — `.env`, `src`, `test`
never ship.

## Commands

| Action | Command |
|--------|---------|
| Install | `pnpm install` |
| Dev API | `pnpm run dev` |
| Build | `pnpm run build` |
| Entity ↔ DB compare (generates snapshots / patch files when models drift) | `pnpm run db:meta:compare` |
| Apply DB patches (migrations registry) | `pnpm run db:migrate` |
| Seed demo customers | `pnpm run db:seed:customers` |

### Postgres (Docker®)

- Up: `docker compose -f infra/docker-compose.postgres.yml up -d`
- Down: `docker compose -f infra/docker-compose.postgres.yml down`

### Dev server

Uses **`tsx watch`** — do **not** start a second instance on port **3001** (`EADDRINUSE`). If the user already runs the API, test against `http://localhost:3001` instead of spawning another server.

If **you** started `pnpm run dev` only to verify, **stop it** when done. Do not kill the user’s dev server without asking.

## Conventions

- Small, focused changes; readable migrations/patches.
- No secrets in git (`.env`, credentials).
- **Team-facing `*.md`:** English only.
- **API errors:** Use stable error codes with `impact` field for the frontend.
- **Translation keys:** MUST be snake_case singular — see [`.devin/rules/translation-key-convention.md`](./.devin/rules/translation-key-convention.md). Every meta file MUST be typed `EntityMeta` (see [`.devin/rules/entity-meta-schema.md`](./.devin/rules/entity-meta-schema.md)) and include `translation_key` (snake_case singular) alongside `entity` (snake_case singular) and `display_field`. All `label_key`/`title_key`/`tooltip` values MUST use the `translation_key` as the entity segment.
- **MVC transport layout:** transport adapters live under `src/controllers/` (`http/`, `nats-sub/`; `nats-req/` is DEPRECATED — NATS req/res is banned, use pub/sub or pub/sub correlation replies) — auth + payload validation + ONE service call + transport response only, NO business logic or DAL imports. Business logic lives in `services/` and must be transport-agnostic. See [`.devin/rules/controller-boundary.md`](./.devin/rules/controller-boundary.md).
- **Casdoor™ integration:** before touching `casdoor-api-client.ts`, user creation/login, WebAuthn, or debugging auth grants, read [`.devin/rules/casdoor-integration.md`](./.devin/rules/casdoor-integration.md) — the two client credential pairs (`idp_*` machine API vs `oidc_*` token grants), `role.users` membership (JWT `roles` claim), `update-role` full-replace semantics, and the WebAuthn discoverable-login limitation on Postgres.

## API Endpoint Conventions

All HTTP endpoints follow a standardized path taxonomy. See
[`.devin/rules/api-path-conventions.md`](./.devin/rules/api-path-conventions.md)
for the full specification.

### Categories

| Category | Path prefix | Purpose |
|---|---|---|
| Entity CRUD | `/api/v1/entities/:entity/...` | RESTful CRUD on database-backed entities |
| Auth RPC | `/api/v1/auth/...` | Authentication, session, MFA, WebAuthn |
| System RPC | `/api/v1/system/...` | Infrastructure, config, runtime reads, health, OpenAPI |
| MCP | `/mcp/...` | AI tool-calling protocol (OAuth + transport) |
| Webhooks (US only) | `/webhook/...` | External callbacks |
| Well-known | `/.well-known/...` | Protocol-mandated discovery (OAuth) |

### Naming convention

- Entity class = **singular** (one row schema). Example: `CustomerEntity`
- PG table = **plural** (collection). Example: `customers`
- URL entity segment = **singular**. Example: `/api/v1/entities/customer/...`
- Translation key entity segment = **singular**. Example: `entities.customer.title`

### Rules

- AUTH and SYSTEM are RPC-style APIs. ENTITIES is RESTful CRUD. Do not mix them.
- MCP is a distinct tool-calling protocol for AIs. Everything under `/mcp/...`
  stays under `/mcp/...`. The `.well-known` discovery URLs are
  protocol-mandated at the root.

### Schema diff safety

If `db-meta/diff-entities-vs-database.json` has `renameHeuristicUserReviewRequired: true`, **ask the user** before applying heuristic renames.

### Database patches vs migrations

- **`pnpm run db:meta:compare`** — run when **entity / model code** changes. It refreshes JSON snapshots and may add a new file under `db-meta/patches/`. Do **not** wire this to **post-merge** (it is not a migration runner). It scans `ENTITY_REGISTRY` (`src/domain/entities/registry.ts`) — **every new `@Entity` class MUST be registered there**, and decorator metadata comes from `@primebrick/dal-pg` (there is no local decorators module — `src/domain/entities/` only holds the registry).
- **`pnpm run db:migrate`** — runs the dal-pg migration engine (`runMigrations`) once, the same code path as service boot: signed `MANIFEST.json` verification, per-schema `<schema>.primebrick_database_patches` registry, mandatory ordered patches.

### Database patch rules

See [.devin/rules/db-patches.md](./.devin/rules/db-patches.md) — **never edit a shipped
patch** (sha256 mismatch is a security event), ship a new one instead. `db-meta/fire-and-forget/`
is retired (deleted); one-off SQL lives in workspace `temp/`, never committed. After adding a
patch, re-sign the manifest: `primebrick-db sign --db-meta db-meta --key @<keyfile> --key-id <id>`.

### Git hooks (optional)

From this repository root:

```bash
git config core.hooksPath .githooks
```

- **`post-merge`** runs **`pnpm run db:migrate`** only (skips if `DATABASE_URL` is unset and there is no `.env`). Set **`PB_SKIP_POST_MERGE_DB_MIGRATE=1`** to skip. Remove any local hook that runs `db:meta:compare` on merge — that belongs to model-change workflows, not pull/merge.

## GitFlow rules

This repository follows GitFlow. AI agents MUST follow these rules.

**See [docs/gitflow.md](./docs/gitflow.md) for complete GitFlow rules, branch management, closing procedure, version tagging, and commit rules.**

## Package Versioning — FIXED versions only (MANDATORY)

All package versions in `package.json` MUST be pinned to exact versions (e.g.
`"typescript": "5.9.3"`). NO ranges (`^`, `~`, `>=`, `*`, `latest`) are allowed
for registry packages. This ensures every dev machine, CI build, and production
rebuild gets the exact same dependency tree that was tested during UAT.

See [.devin/rules/package-versioning.md](./.devin/rules/package-versioning.md)
for the full rule and upgrade procedure.

## Config Table Standard (`config_entries`)

The `config_entries` table is the canonical Config Table standard for
Primebrick. It stores key/value configuration rows with metadata that drives
both BE validation and FE widget selection.

### Schema

| Column | Type | Description |
|--------|------|-------------|
| `key` | varchar(100) NOT NULL | Unique config key (e.g. `oidc_issuer_url`) |
| `value` | text nullable | Config value (always TEXT — type conversion at read time) |
| `type` | varchar(50) NOT NULL | Config value type (see `ConfigType` in SDK) |
| `type_config` | text nullable | JSONB-text extra per-type config (badge inline values, list API URL, etc.) |
| `label_key` | varchar(100) nullable | i18n key for the setting title |
| `description_key` | varchar(100) nullable | i18n key for the explanatory description |
| `reserved` | boolean NOT NULL DEFAULT false | If true, the row is system-critical: editable but not deletable |
| `group_key` | varchar(100) nullable | UI grouping key (null/empty = ungrouped, top of list). DAL sorts by `group_key ASC, key ASC`. |
| audit + soft-delete fields | — | Standard `@AuditTrail()` + `@DeletableField()` columns |

### Config types

| Type | FE widget | BE validation |
|------|-----------|---------------|
| `string` | text input | none |
| `text` | textarea | none |
| `boolean` | switch | must be `"true"` or `"false"` |
| `bigint` | numeric input | must be an integer (coerced to JS `BigInt`) |
| `number` | numeric input | must be a number (regex `/^-?\d*\.?\d+$/`, coerced to JS `Number`) |
| `money` | numeric input + currency symbol | must be a number (regex `/^-?\d*\.?\d+$/`, amount is JS `Number`, currency in `type_config`) |
| `badge` | ComboSelect (inline values from `type_config.values`) | must be in `type_config.values` |
| `single_select` | ComboSelect (options from `type_config.api_url` or `type_config.values_source`) | none (validated by the BE catalog code) |
| `multi_select` | ComboSelect (multi-mode, options from `type_config.api_url` or `type_config.values_source`) | none (value stored as comma-separated string) |
| `url` | UrlInput (protocol selector + URL input) | must be a valid URL (`new URL()`), protocols checked against `type_config.allowed_protocols` |
| `secret` | password input (masked) | none (empty string = "leave unchanged") |
| `json` | textarea | must be valid JSON |
| `date` | DateWheelPicker | none (format validated by FE) |
| `datetime` | DateWheelPicker (includeTime) | none (format validated by FE) |
| `time` | DateWheelPicker (timeOnly) | none (format validated by FE) |
| `email` | EmailInput (native email input) | must match email regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` |
| `phone` | PhoneInput (country prefix selector + tel input) | validated via `libphonenumber-js` `parsePhoneNumber(value, country).isValid()`, country from `type_config.country` |

The conceptual type `"integer"` was renamed to `"bigint"` to make the
backing JS type explicit. Existing rows are migrated by a fire-and-forget
SQL patch (`rename_integer_to_bigint_config_type.sql`).

The `money` type is a primitive numeric display type — the amount is a
JS `Number`, and currency metadata is stored in `type_config`. There is
no `Money` composite wire type.

### `type_config` JSON shapes

**money:**
```json
{ "currency": "EUR" }
```

**badge:**
```json
{
  "values": {
    "value1": { "label_key": "i18n.key.for.value1", "color": "primary" },
    "value2": { "label_key": "i18n.key.for.value2", "color": "destructive" }
  }
}
```

**list / single_select / multi_select:**
```json
{
  "api_url": "/api/v1/system/roles/active",
  "api_verb": "GET",
  "value_field": "idp_role",
  "label_field": "label_key"
}
```

Or using built-in values_source:
```json
{
  "values_source": "currencies"
}
```

**url:**
```json
{
  "default_protocol": "https",
  "allowed_protocols": ["http", "https", "redis", "rediss", "tcp"]
}
```

**phone:**
```json
{
  "country": "IT",
  "allowed_countries": ["IT", "US", "GB", "FR", "DE", "ES", "PT"]
}
```

**email:** no `type_config` required — validation is inherent to the type.```

### CRUD endpoints

All endpoints are admin-only (`AUTHENTICATED_ADMIN`):

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/entities/config_entry/meta` | Entity metadata |
| GET | `/api/v1/entities/config_entry/list` | All rows (secrets masked to `null`) |
| GET | `/api/v1/entities/config_entry/:uuid` | Single row (secret masked) |
| POST | `/api/v1/entities/config_entry` | Create — `{entity, translations?}` envelope |
| PUT | `/api/v1/entities/config_entry/:uuid` | Update value (validates type) — `{entity, translations?}` envelope |
| DELETE | `/api/v1/entities/config_entry/:uuid` | Soft-delete (reserved rejected, step-up MFA) |
| POST | `/api/v1/entities/config_entry/bulk-delete` | Bulk soft-delete (reserved rejected, step-up MFA) |
| POST | `/api/v1/entities/config_entry/:uuid/restore` | Restore soft-deleted row |

### Security

- **Reserved rows** are editable but cannot be deleted (returns 403 with
  `internal_code: "reserved_config_cannot_be_deleted"`).
- **Reserved rows** cannot change `type` or `type_config` (returns 403 with
  `internal_code: "reserved_config_type_cannot_change"`). Only `value` is
  updatable for reserved rows.
- **Vault-custodied keys** are refused at construction on both create and
  update (400, `internal_code: "VAULT_CUSTODIED_KEY"`): a key already living
  in the vault can never be (re)written through config — consumers read the
  vault, so the config write would be an inert plaintext resurrection the
  boot sweep later destroys unmigrated. Write and rotate those secrets
  through the vault surface (storage module → vault entries). The probe is
  existence-based: a key not yet in the vault stays the legitimate
  transitory birth path of fresh installs (arch-vault-kms V3).
- **Non-reserved rows** allow `value`, `type`, and `type_config` updates.
- **Delete and bulk-delete** require step-up MFA (X-MFA-Action-Authorization header).
- **Secret values** are masked to `null` in API responses. An empty PUT body
  for a secret means "leave unchanged".
- **Writes** invalidate and reload the in-memory auth configuration cache.
- **Typed values** are coerced at the SDK/BE boundary: `bigint` values
  become native `bigint`, `number`/`money` values become `number`. The BE
  serializes typed input via `serializeConfigValue()` before storing it in
  the text `value` column, and coerces values before returning them to the FE.
- **Request bodies** are parsed with the SDK's BigInt-safe `extJsonBodyParser()`
  (replaces `express.json()`): EVERY JSON integer decodes as `bigint` — body
  schemas must use `zBoundedInt(min, max)` from `src/http/validation.ts`
  instead of `z.number().int()`. `version` arrives as `bigint` too.
- **Write payloads** follow the `{entity, translations?}` envelope standard —
  see `.devin/rules/api-path-conventions.md` (Write-payload standard). Flat
  entity bodies are rejected with `400`. `translations` piggyback rows
  require `TRANSLATIONS_MANAGE` and are written in the same transaction.

### Files

- Entity: `src/modules/auth/config_entry_entity.ts`
- Service: `src/modules/auth/services/config-entries.service.ts` (`DomainService` subclass — no separate `*_dal.ts` layer)
- Router: `src/controllers/http/auth/config-entries.router.ts`
- Meta: `src/modules/auth/config-entries.meta.ts`
- DB patch: `db-meta/patches/00000000000000_init_database.sql`
- Migration: `db-meta/fire-and-forget/add_config_table_standard_columns.sql` (historical — FnF dir retired 2026-10; today such a change ships as a `db-meta/patches/` file)

## Further documentation

See `docs/ai/` for skills selection and suggested workflows.
DAL access: `.devin/rules/dal-usage.md` — governed `DomainService`/`svc` API;
no consumer `*_dal.ts`/`*-repo.ts` layer; `getDal()`/`initDal()` are
allowlist-restricted (`.devin/check-standards.json`).

## RBAC Permission System

### Architecture

The backend uses a wildcard-based RBAC system with pattern matching:

- **Source of truth**: `Permission` registry in `@primebrick/sdk` (`src/auth/permissions.ts`) defines all available permissions
- **Role mappings**: Stored in `role_mappings` table (columns: `idp_role`, `permissions` array, `is_admin` boolean)
- **Permission format**: Lowercase dotted notation, **singular** entity scopes (e.g., `customer.read.all`, `customer.read.single`). Wildcards in role grants (`customer.*`, `customer.read.*`, `*`).
- **Admin bypass**: Users with `is_admin=true` bypass all permission checks.
  For high-risk non-CRUD operations that must be **explicitly** admin-only
  (not just bypassed), use the `Permission.AUTHENTICATED_ADMIN` sentinel.
  This sentinel requires `req.user.isAdmin === true` and must appear alone
  in the permission array (same rule as `PUBLIC` and `AUTHENTICATED_USER`).
  Example: `POST /api/v1/entities/user_profile/:uuid/change-password`.

### Permission Structure (closed grammar)

Permissions follow the pattern: `{scope}.{action}.{qualifier}` — enforced by
`src/http/__tests__/rbac-convention.test.ts`:

- **Reads**: `{scope}.read.single|all|audit` + qualifier-free `{scope}.export`
- **Writes**: `{scope}.{create|update|delete|restore|duplicate}.{single|bulk}`
- **Service actions**: `{scope}.{verb}` where the verb is not a reserved entity
  op (e.g. `emailsender.send`)
- Scopes are **singular** snake_case and may be multi-segment
  (`modules.config`, `emailsender.provider`)
- `read.bulk`, `create.all`, `export.single`, `export.bulk` are invalid

Examples:
- `customer.read.all` - List all customers
- `customer.read.single` - Read single customer
- `customer.read.audit` - Read customer audit trail
- `customer.create.single` - Create single customer
- `customer.create.bulk` - Bulk create customers
- `customer.update.single` - Update single customer
- `customer.update.bulk` - Bulk update customers
- `customer.delete.single` - Delete single customer
- `customer.delete.bulk` - Bulk delete customers
- `customer.restore.single` - Restore single customer
- `customer.restore.bulk` - Bulk restore customers
- `customer.duplicate.bulk` - Bulk duplicate customers
- `customer.export` - Export customers
- `modules.read.all` - List all modules

### Entity `/meta` actions contract

Every entity `/meta` response includes an `actions` array **derived from the
registered route table** (`src/http/entity-actions.ts` → `deriveEntityActions`).
Each entry is `{ op, permissions[], sentinel?, enabled }`. The array ALWAYS
contains the full standard op vocabulary — an op whose route is absent is
emitted explicitly with `enabled: false`:

- `enabled: false` → unavailable for everyone (route missing OR product-disabled
  via `actions_overrides` in `*.meta.ts`) → FE never renders the CTA
- `enabled: true` → FE renders subject to per-user permissions

Standard ops: `list`, `meta`, `get`, `create.single`, `update.single`,
`delete.single`, `restore.single`, `read.audit`, `export`, `delete.bulk`,
`restore.bulk`, `duplicate.single`, `duplicate.bulk`. Ops are derived from
`method + path suffix` (`POST /:uuid/restore` → `restore.single`,
`POST /bulk-delete` → `delete.bulk`, etc.). Non-standard collection/single-record
actions map to their last path segment (`check-availability`, `change-password`).
`actions_overrides` may only toggle `enabled` on existing ops — it never
invents operations.

Entity ops that live **outside** `/api/v1/entities/:entity` (e.g. user
management under `/api/v1/auth/users`) are included via the `extraScans`
parameter of `deriveEntityActions` — pass the mounted router + its prefix
(see `userProfilesRouter(users)` in `src/controllers/http/auth/user-profiles.router.ts`).

### Wildcard Support

- `customer.*` matches all customer permissions
- `customer.read.*` matches all customer read permissions
- `*` matches everything (equivalent to admin)

### Role Mappings (Casdoor™ Integration)

The system is integrated with Casdoor™ IDP. Role names must match Casdoor™ roles (snake_case):

- `administrators` - Admin role (`is_admin=true`, bypasses all checks)
- `collaborator` - Full access to customers (`permissions: ["customer.*"]`)
- `guest` - Read-only access (`permissions: ["customer.read.*"]`)

### Implementation Details

**Files:**
- `@primebrick/sdk` → `src/auth/permissions.ts` - `Permission` registry (single source of truth)
- `src/modules/auth/rbac.middleware.ts` - RBAC middleware with admin bypass
- `src/modules/auth/auth.middleware.ts` - Auth middleware with permission expansion
- `src/modules/auth/services/role.service.ts` - `RoleService` (role mappings absorbed — `DomainService` base)
- `src/http/entity-actions.ts` - `deriveEntityActions` (route table → `meta.actions`)
- `src/http/__tests__/rbac-convention.test.ts` - Convention audit test

**Key functions:**
- `expandPermissions(roles, getRoleMappingFn)` - Returns `{ patterns, isAdmin }`
- `isPermissionGranted(userPermissions, requiredPermission)` - Pattern matching with wildcard support
- `matchesWildcard(pattern, permission)` - Converts wildcard to regex for matching

**RBAC Middleware Flow:**
1. Check if `req.user.isAdmin` is true → bypass all checks
2. For non-admin users, use pattern matching on `req.user.permissions`
3. Support both "any" (OR) and "all" (AND) modes

### Adding New Permissions

1. Add permission constant to `Permission` enum in `permissions.ts`
2. Use the permission in route handlers via `rbacHandler([Permission.NEW_PERMISSION])`
3. Update role mappings in database to grant the permission (or use wildcard)
4. No need to update `getAllPermissions` - source of truth is the enum

### Testing

When testing RBAC changes, ensure the role mapping cache is reloaded by restarting the backend server after database updates.

## Documentation (3 tiers — see `.devin/rules/docs-audience.md`)

- `docs/dev-guide/` — **developer documentation** (architecture, API
  conventions, RBAC internals, entity-meta contract, env config). Synced to
  `docs.primebrick.dev` under the dev section; never ingested into the
  end-user AI KB.
- `docs/user-guide/` — **end-user documentation**. `generated/` holds the
  metadata-derived entity manual pages produced by the docs pipeline
  (AUTO-GENERATED — never hand-edit); hand-authored end-user pages live at
  the root. Ingested into the AI KB AND published.
- `docs/ai/`, `docs/skills/` — agent/internal docs, never synced or ingested.

- **Ordering**: each dir has its own `_order.json` defining sidebar page order
- **Conventions**: see `.devin/rules/docs-dev-guide.md` for editorial rules
- **Mermaid**: use `<Mermaid chart={...} />`, never ` ```Code ` or ` ```mermaid `
- **Do NOT hand-edit** files in `docs/ai/` or `docs/skills/` — those are internal

## Logging & Telemetry

- Use `logger` from `@primebrick/sdk` — never `console.*` in new code.
- Telemetry/logging settings are `config_entries` rows (`telemetry_enabled`, `otel_*`, `log_*`) — the single point of configuration. No env vars besides `DATABASE_URL` + `DATABASE_SCHEMA` (the declared schema domain — `public,system,custom` for the BE; closed-set validated by `assertDbEnv()`).
- `src/observability/logging-init.ts` installs the console bridge (first import in `src/index.ts`); `src/observability/telemetry.ts` loads config, inits/restarts OTel, and broadcasts `config.changed` on config writes (wired in `ConfigEntriesService.reloadCache`).
- See [.devin/rules/logging-telemetry.md](./.devin/rules/logging-telemetry.md).
