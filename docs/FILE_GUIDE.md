# File Guide

## Repository map

~~~text
backend/        Express API, PostgreSQL migrations, Kafka workers, Node tests
frontend/       Existing React/TypeScript/Vite UI and tests
benchmarks/     Existing k6 scenarios and result generation
docs/           Architecture, migration, and interview guides
docker-compose.yml
.env.example
~~~

Generated node_modules, dist, coverage, test database files, and browser reports are not maintained source.

## Backend

| File | Responsibility |
|---|---|
| package.json / package-lock.json | Node dependencies, reproducible installation, dev/start/migrate/test/check scripts. |
| Dockerfile / .dockerignore | Node 24 runtime, production dependencies, unprivileged container user. |
| src/server.js | Validates configuration, migrates, seeds, connects Redis/Kafka, starts Express, and closes resources on shutdown. |
| src/config.js | Environment variable parsing, defaults, validation, and benchmark-only failure injection. |
| src/db.js | PostgreSQL pool plus a transaction helper that always uses one checked-out client. NUMERIC stays a string. |
| src/migrate.js | Ordered SQL migrations, advisory lock, SHA-256 validation, and checked adoption of Flyway CRC32 history. |
| src/app.js | Express routes, middleware, cookies, CORS, body parsing, authentication, authorization, health, and problem responses. |
| src/auth.js | BCrypt, access JWTs, registration/account creation, refresh rotation, logout, and current-user authentication. |
| src/banking.js | Account views, beneficiary lifecycle/ownership, and notification reads. |
| src/transfers.js | Command validation, Java-compatible request hashes, locks, fraud coordination, balances, ledger, audit, and outbox. |
| src/fraud.js | Four typed rules, decision persistence, and administrator rule updates. |
| src/events.js | Audit and event envelopes, outbox publisher, atomic deduplicated projection, Kafka runtime, retries, DLT capture/replay. |
| src/rate-limiter.js | Atomic Redis Lua counters with explicit fail-open/fail-closed behavior. |
| src/shared.js | Stable errors, validation, pagination, exact paise/decimal conversion, lossless numeric JSON, and row mapping. |
| src/seed.js | Original demo users/accounts/transfer, inserted atomically only into an empty user database. |
| src/openapi.js | OpenAPI description served at /v3/api-docs and the existing Swagger URL. |
| scripts/check.js | Syntax checks for JavaScript source and tests. |
| test/domain.test.js | Decimal precision, hashing, validation, configuration, transaction lifecycle, rate limits, and consumer retries. |
| test/app.test.js | Health, auth requirements, Swagger, errors, cookie attributes, and CORS. |
| test/integration/banking.test.js | Real PostgreSQL migrations, legacy compatibility, concurrency, rollback, fraud, ownership, event services, and seeding. |
| test/infrastructure/services.test.js | Opt-in live Kafka outbox/DLT/replay and Redis counter tests with isolated topics, schemas, and keys. |

Paths in the table are relative to backend.

## SQL migrations

| File | Contents |
|---|---|
| V1__initial_schema.sql | Users, refresh tokens, accounts, beneficiaries, transfers, ledger, fraud, audit, outbox, deduplication, and notifications. |
| V2__default_fraud_rules.sql | Original maximum amount, velocity, daily total, and beneficiary-age defaults. |
| V3__dead_letter_events.sql | Durable DLT records and replay state. |
| V4__immutable_balanced_ledger.sql | PostgreSQL ledger mutation rejection and deferred balancing trigger. |

The scripts are unchanged from the Java backend and live in backend/migrations. The migration runner separately creates node_schema_migrations to track Node adoption/application. Do not edit an installed migration.

## Frontend

The frontend design and application source are unchanged.

| File or directory | Responsibility |
|---|---|
| src/main.tsx, src/App.tsx | React startup, providers, and application routing. |
| src/AuthContext.tsx | Login/session lifecycle and current-user state. |
| src/api.ts | Bearer token, refresh-cookie retry, JSON requests, and stable error handling. |
| src/types.ts | Existing backend response types. |
| src/pages/AuthPage.tsx | Login and registration interface. |
| src/pages/Dashboard.tsx | Customer/admin navigation and dashboard frame. |
| src/sections/Overview.tsx | Account overview. |
| src/sections/TransferForm.tsx | Beneficiary selection and idempotent transfer submission. |
| src/sections/History.tsx | Transfer history. |
| src/sections/Beneficiaries.tsx | Beneficiary management. |
| src/sections/Notifications.tsx | In-app notifications and read actions. |
| src/sections/AdminPanel.tsx | Fraud controls, decisions, audit, outbox, and DLT replay. |
| src/styles.css | Existing visual appearance. |
| src/test | Component smoke test and test environment setup. |
| e2e/banking.spec.ts | Customer sign-in/transfer navigation and administrator operations checks. |
| vite.config.ts | React/Vite configuration and /api proxy to localhost:8080. |
| playwright.config.ts | Chromium browser workflow configuration. |
| Dockerfile, nginx.conf | Static frontend build and backend reverse proxy. |
| package.json, package-lock.json, tsconfig*.json | Existing build dependencies and TypeScript configuration. |

## Request flow

1. Express parses numeric JSON without losing precision and validates the command.
2. Authentication verifies the JWT and reloads the enabled user and current role.
3. Redis applies the configured bucket/window policy.
4. The service runs a PostgreSQL transaction on one connection.
5. Transfers lock the customer and account rows, evaluate fraud, and commit all financial state together.
6. The response keeps the original fields consumed by React.
7. In async mode, the outbox worker publishes after commit; Kafka projection atomically claims the event and writes its effects.

## Root and benchmark files

The Compose file retains PostgreSQL, Kafka KRaft, Redis, backend, and frontend services, ports, and named data volumes. It now builds an Express backend and gates frontend startup on backend readiness.

The environment template documents local settings. The Git ignore file excludes generated artifacts and secrets. The k6 script and result format remain unchanged; benchmark instructions describe the Node environment settings.
