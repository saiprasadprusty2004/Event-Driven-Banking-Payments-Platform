# Event-Driven Banking & Payments Platform

An INR banking platform built with **Node.js, Express, PostgreSQL, Kafka, Redis, React, TypeScript, Vite, Docker Compose, and JWT**.

The backend is a modular monolith. The React interface, PostgreSQL business schema, API routes, demo credentials, Kafka event envelope, and banking workflows are preserved from the original implementation.

## Features

- Registration, login, access JWTs, rotating refresh cookies, logout, and role-aware access.
- Zero-balance savings accounts for new customers and funded demo accounts.
- Beneficiary creation, rename, soft deletion, and ownership checks.
- Internal INR transfers with idempotency keys and canonical request hashes.
- Deterministic PostgreSQL account locks, version-checked updates, exact decimal arithmetic, and double-entry ledger postings.
- Synchronous maximum-amount, rolling-velocity, UTC daily-total, and beneficiary-age fraud rules.
- Transfer, balances, ledger, fraud decision, audit, and outbox committed in one transaction.
- Kafka publication, bounded retries, dead-letter capture, administrator replay, and consumer deduplication.
- Redis rate limits that fail closed for authentication and transfers.
- Customer and administrator dashboards, OpenAPI/Swagger, readiness and liveness endpoints.
- Node unit/API tests, real PostgreSQL migration/concurrency tests, React tests, browser tests, and k6 scenarios.

## Architecture

~~~text
React / TypeScript / Vite
          |
          | access JWT + HttpOnly refresh cookie
          v
Express REST API
          |
          +-- PostgreSQL transaction:
          |   idempotency -> fraud -> account updates -> ledger -> audit + outbox
          |
          +-- Outbox poller -> Kafka -> idempotent projector
                                         |-- notification
                                         +-- event audit
Redis: request rate limits
~~~

PostgreSQL remains the source of truth. Kafka carries post-commit work. Fraud checks remain synchronous because they decide whether money can move. PROCESSING_MODE=sync performs equivalent projection inside the transfer transaction for benchmark comparison.

## Quick start

Install Docker Desktop with Compose, then run from the repository root:

~~~powershell
Copy-Item .env.example .env
docker compose up --build
~~~

- UI: [localhost:5173](http://localhost:5173)
- Swagger: [localhost:8080/swagger-ui.html](http://localhost:8080/swagger-ui.html)
- Readiness: [localhost:8080/actuator/health/readiness](http://localhost:8080/actuator/health/readiness)

| Role | Email | Password |
|---|---|---|
| Customer | customer@bank.local | Customer@123 |
| Recipient | recipient@bank.local | Customer@123 |
| Administrator | admin@bank.local | Admin@123 |

Demo data is inserted only when the user table is empty and APP_DEMO_DATA=true. Initial balances after the demo transfer are INR 247,500 and INR 52,500.

Stop with **docker compose down**. Do not add **-v** unless you intend to delete the persisted database and Redis volumes.

## Local development

Use **Node.js 24.15 or newer** for both applications. Java and Maven are no longer required.

Start PostgreSQL, Kafka, and Redis:

~~~powershell
docker compose up -d postgres redis kafka
~~~

In one terminal:

~~~powershell
cd backend
npm ci
npm run dev
~~~

In another:

~~~powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
~~~

Backend npm scripts load the repository-root .env file. Vite proxies /api to localhost:8080. Migrations run automatically before the API starts; **npm run migrate** runs them separately.

Configuration supports POSTGRES_HOST/PORT/DB/USER/PASSWORD, or DATABASE_URL. Existing DB_URL values with a jdbc:postgresql prefix are accepted. Other settings include REDIS_URL or REDIS_HOST/PORT, KAFKA_BOOTSTRAP_SERVERS, JWT_SECRET, APP_CORS_ALLOWED_ORIGIN, COOKIE_SECURE, APP_DEMO_DATA, and PROCESSING_MODE. See [the environment template](.env.example) and [config.js](backend/src/config.js).

## Upgrading an existing database

Back up PostgreSQL, stop the old backend, and start the Node backend against the same database. Keep the PostgreSQL volume, Redis volume, JWT secret, Kafka topics, and consumer groups.

The four original SQL migrations are unchanged in [backend/migrations](backend/migrations). The Node migration runner validates the existing Flyway versions, script names, success flags, and CRC32 checksums before recording them in node_schema_migrations. It applies missing migrations transactionally under an advisory lock. An unknown preexisting schema or checksum mismatch stops startup rather than silently recreating tables.

Existing users, BCrypt hashes, refresh-token hashes, request hashes, balances, transfers, ledger entries, notifications, audits, outbox rows, and dead-letter records remain usable. HMAC JWT validation accepts the algorithms the previous backend could select. Run only one backend generation during cutover.

## REST API

All business routes remain under /api/v1.

| Area | Routes |
|---|---|
| Authentication | POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET /auth/me |
| Accounts | GET /accounts |
| Beneficiaries | GET/POST /beneficiaries; PUT/DELETE /beneficiaries/{id} |
| Transfers | POST/GET /transfers; GET /transfers/{id} |
| Notifications | GET /notifications; PATCH /notifications/{id}/read |
| Administration | fraud-rules, fraud-decisions, audit-events, outbox, dead-letters, retries, and summary under /admin |

POST /transfers requires an Idempotency-Key of 8–120 characters. Same key and payload returns the original transfer with idempotentReplay=true; a changed payload returns 409. Money is computed in integer paise and persisted as NUMERIC(19,2). Lossless JSON parsing/serialization preserves the existing numeric response format.

Empty mutation responses use HTTP 204, which the existing React API client supports. Swagger and /v3/api-docs retain their previous URLs. Health URLs remain compatible; they are Express routes rather than Spring Actuator.

## Transfer and event guarantees

A checked-out pg connection owns each BEGIN/COMMIT/ROLLBACK transaction. Customer advisory locks serialize concurrent idempotency and fraud-history decisions. Both account rows are locked in UUID order with FOR UPDATE; updates also check and increment the existing version column.

Completed transfers write one debit and one credit. PostgreSQL triggers forbid ledger updates/deletes and check that inserted postings form exactly two balanced entries at commit. These checks do not constitute a complete external reconciliation system.

The outbox poller locks batches with SKIP LOCKED, waits for Kafka acknowledgment, and records attempts and publication status. After five failed publication attempts the row becomes FAILED and can be retried by an administrator.

The consumer tries projection four times total, then awaits publication to the .DLT topic. A separate consumer persists dead letters for administrator replay. The original event ID survives replay. A unique processed-event claim, notification, and audit projection commit together, so repeated deliveries do not repeat their effects.

Kafka delivery is **at least once**, not a claim of exactly-once delivery across PostgreSQL and Kafka.

## Security

BCrypt cost 12, 15-minute signed access tokens held in browser memory, random refresh tokens stored only as SHA-256 hashes, and HttpOnly/SameSite=Strict refresh cookies are retained. Refresh rotation locks the stored token so concurrent refreshes cannot reuse it. Current user roles and enabled state are reloaded from PostgreSQL.

Express validates input and ownership, uses parameterized SQL, limits JSON body size, adds security headers, and returns sanitized problem responses. Redis counters and expiry are updated atomically with Lua. Registration/login/transfers fail closed if Redis is unavailable; beneficiary creation retains fail-open behavior.

For deployment outside local demos, configure a strong JWT_SECRET, HTTPS, COOKIE_SECURE=true, restricted database/Kafka access, and managed secrets. Proxy trust is not enabled by default; configure it narrowly if introducing a trusted reverse proxy.

## Verification

~~~powershell
cd backend
npm test
npm run check

# Use a dedicated test database. Tests create and remove unique test schemas.
$env:TEST_DATABASE_URL='postgresql://banking:banking@localhost:5432/banking'
npm run test:integration
npm run test:coverage

# Optional live Kafka/Redis verification (creates isolated test topics/keys):
$env:TEST_KAFKA_BROKERS='localhost:9092'
$env:TEST_REDIS_URL='redis://localhost:6379'
npm run test:infrastructure

cd ../frontend
npm test
npm run build

# With the complete stack running:
npx playwright install chromium
npm run e2e
~~~

The migration was checked locally with **34 passing backend tests**, including real PostgreSQL concurrency, Flyway adoption, rollback, ledger immutability, API ownership, refresh rotation, fraud, outbox/DLT service behavior, and demo seeding. The React component test and production build also passed. Broker calls in the local event-service tests are controlled test doubles: a live Kafka/Redis stack and Docker image build still require environment-level verification.

Coverage reports reflect the modules exercised by the selected tests; unexecuted startup and live-broker wiring must not be treated as verified. Historical Java/JaCoCo measurements no longer describe this backend.

## Benchmarks and scope

The existing k6 scenarios remain in [benchmarks](benchmarks/README.md): normal, duplicate, contention, and insufficient. See that guide for run instructions and result reporting.

Version 1 remains limited to INR transfers between platform accounts. External payment rails, cards, FX, KYC, email/SMS, and manual fraud review remain outside scope.

See [FILE_GUIDE](docs/FILE_GUIDE.md) and [MIGRATION](docs/MIGRATION.md) for details.
