# Event-Driven Banking & Payments Platform

A portfolio-grade modular monolith for INR transfers, built with Java 17, Spring Boot 4.1, PostgreSQL, Kafka, Redis, React, TypeScript, Vite, Docker Compose, and JWT.

The project demonstrates the parts of payment engineering that are easy to describe but harder to implement correctly: deterministic account locking, idempotent commands, atomic double-entry postings, synchronous fraud decisions, transactional outbox delivery, and idempotent Kafka consumers.

## What is implemented

- Customer registration, login, refresh-token rotation, logout, profile, and role-aware access.
- A zero-balance INR savings account for every new customer.
- Seeded customer, recipient, administrator, funded accounts, beneficiary, and transfer history for local demos.
- Beneficiary creation, rename, soft deletion, and ownership checks.
- Idempotent internal transfers with request-payload hashing and conflict detection.
- Deterministic PostgreSQL pessimistic row locking plus JPA optimistic versions.
- Atomic debit/credit balances and immutable double-entry ledger postings.
- Typed fraud rules for maximum amount, rolling velocity, daily total, and beneficiary age.
- Transactional transfer, ledger, fraud-decision, audit, and outbox writes.
- Kafka outbox publishing, bounded retry/DLT handling, durable administrator replay, and consumer deduplication.
- Redis rate limits with stricter failure behavior for authentication and transfers.
- Customer and administrator React dashboards.
- Unit, context, migration, concurrency, component, and browser workflow tests.
- Repeatable k6 scenarios and machine-readable/Markdown result generation.

## Architecture

The backend is one deployable application split into domain packages. PostgreSQL is the source of truth. Redis is used only for rate-limit counters. Kafka carries post-commit work.

```text
React UI
   │  access JWT + refresh cookie
   ▼
Spring REST controllers
   │
   ├─ synchronous: validation → fraud → account locks → transfer + ledger
   │                                      │
   │                                      └─ audit + outbox in same transaction
   │
   └─ asynchronous: outbox poller → Kafka → idempotent projector
                                              ├─ notification
                                              └─ event audit projection
```

Fraud evaluation stays synchronous because it decides whether money may move. Notification and event projection happen asynchronously in the normal profile. The `sync` processing mode performs equivalent projection work inline for benchmark comparison.

## Quick start with Docker Compose

Prerequisite: Docker Desktop with Compose.

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open:

- UI: `http://localhost:5173`
- OpenAPI/Swagger UI: `http://localhost:8080/swagger-ui.html`
- Readiness: `http://localhost:8080/actuator/health/readiness`

Demo credentials:

| Role | Email | Password |
|---|---|---|
| Customer | `customer@bank.local` | `Customer@123` |
| Administrator | `admin@bank.local` | `Admin@123` |

The recipient account uses `recipient@bank.local` / `Customer@123`. Seed data is inserted only when the user table is empty and `APP_DEMO_DATA` is enabled.

Stop the stack with `docker compose down`. Add `-v` only when you intentionally want to delete the persisted PostgreSQL and Redis volumes.

## Local development

Backend requirements: JDK 17. Maven does not need to be installed because the wrapper is included.

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

Frontend requirements: Node 24.15 or newer.

```powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
```

The Vite development server proxies `/api` to `http://localhost:8080`.

## REST surface

All routes are under `/api/v1`.

| Area | Routes |
|---|---|
| Authentication | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`; `GET /auth/me` |
| Accounts | `GET /accounts` |
| Beneficiaries | `GET/POST /beneficiaries`; `PUT/DELETE /beneficiaries/{id}` |
| Transfers | `POST/GET /transfers`; `GET /transfers/{id}` |
| Notifications | `GET /notifications`; `PATCH /notifications/{id}/read` |
| Administration | fraud rules/decisions, audit events, outbox state/retry, and summary under `/admin/**` |

`POST /transfers` requires an `Idempotency-Key` header between 8 and 120 characters. Replaying the same key and payload returns the original transfer with `idempotentReplay: true`; reusing the key for a different payload returns HTTP 409.

## Security model

- BCrypt cost 12 password hashes.
- Fifteen-minute signed access JWTs held in browser memory.
- Random refresh tokens stored only as SHA-256 hashes in PostgreSQL.
- Refresh tokens rotate on every refresh and are sent in `HttpOnly`, `SameSite=Strict` cookies.
- Stateless Spring Security with `CUSTOMER` and `ADMIN` roles.
- Narrow CORS origin, DTO validation, ownership checks, and sanitized RFC 9457-style problem responses.
- Redis-backed limits for registration, login, beneficiary creation, and transfer submission.

Use a unique strong `JWT_SECRET`, HTTPS, `COOKIE_SECURE=true`, a real secret manager, and production-grade Kafka/PostgreSQL security outside local development.

## Transfer guarantees

Within one Spring transaction, the service:

1. Resolves or rejects an existing idempotency record.
2. Validates the active beneficiary and ownership.
3. Sorts both account UUIDs and obtains `FOR UPDATE` row locks in that order.
4. Evaluates typed fraud rules and records rejected attempts before any posting.
5. Checks the balance while locks are held.
6. Updates both balances and writes exactly one debit and one credit ledger entry.
7. Writes the completed transfer, fraud decision, audit row, and outbox row.
8. Commits everything together or rolls everything back.

The database unique constraint on `(user_id, idempotency_key)` resolves concurrent duplicates. A PostgreSQL-specific Flyway migration rejects ledger updates/deletes and defers a balanced-two-posting check until commit. Account balances also carry optimistic `@Version` fields as a stale-write safeguard.

The outbox gives atomicity between business state and the intent to publish, not magical exactly-once Kafka delivery. Delivery is at least once; a unique `(event_id, consumer_name)` processed-event record makes notification and audit effects effectively once.

## Tests

```powershell
cd backend
.\mvnw.cmd test
.\mvnw.cmd verify

cd ..\frontend
npm test
npm run build
```

With Docker available, Testcontainers exercises PostgreSQL migrations and concurrent transfers against the real database. With the complete stack running and Playwright's Chromium installed:

```powershell
cd frontend
npx playwright install chromium
npm run e2e
```

JaCoCo always reports actual coverage at `backend/target/site/jacoco/index.html`. The optional gate is explicit:

```powershell
.\mvnw.cmd -Pcoverage-gate verify
```

That command fails below 85%; the number is a target, not a claim.

## Benchmarks

Install k6, start the stack, and run:

```powershell
$env:SCENARIO='normal'
$env:VUS='50'
$env:DURATION='30s'
k6 run benchmarks/k6/transfers.js
```

Available scenarios are `normal`, `duplicate`, `contention`, and `insufficient`. See `benchmarks/README.md` for the controlled async-versus-sync comparison and failure-injection procedure. Each run writes `benchmarks/results/summary.json` and `benchmarks/results/report.md`.

## Metric status

| Resume metric | Status in this repository |
|---|---|
| 500 concurrent requests/users | Target; k6 scenario supplied, not measured here |
| 100% ledger consistency | Target; invariants/tests supplied, benchmark evidence still required |
| ~35% latency reduction | Target; comparable `sync` and `async` modes supplied, not measured here |
| 99.9% event processing | Target; retry, DLT, failure injection, and deduplication supplied, not measured here |
| 85% backend coverage | Not met: latest local run measured **28.60%** (137/479 lines); Docker-gated integration tests were skipped |

Do not move a value into an achieved section until a committed benchmark report records the environment, parameters, and result.

## Documentation

- [`docs/FILE_GUIDE.md`](docs/FILE_GUIDE.md) explains every maintained file and the end-to-end flows.
- [`docs/INTERVIEW_QA.md`](docs/INTERVIEW_QA.md) contains project-specific interview questions with defensible answers.
- [`benchmarks/README.md`](benchmarks/README.md) explains load scenarios and honest result reporting.

## Scope

Version 1 is intentionally limited to INR transfers between accounts in this platform. External bank rails, cards, currency conversion, email/SMS, KYC, held funds, and manual fraud review are outside scope. The modular package boundaries and event envelope make later service extraction possible without pretending that a distributed deployment is already necessary.
