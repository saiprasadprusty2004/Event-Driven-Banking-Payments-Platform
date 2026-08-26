# Complete File Guide

This guide describes every maintained source and configuration file in the repository. Generated directories such as `backend/target`, `frontend/dist`, `frontend/node_modules`, Playwright reports, and benchmark result files are deliberately excluded because they are build output rather than authored source.

## Repository map

```text
.
├── backend/       Spring Boot modular monolith, migrations, and tests
├── frontend/      React/Vite client, component tests, and browser tests
├── benchmarks/    k6 scenarios and result-generation instructions
├── docs/          Engineering guide and interview preparation
├── docker-compose.yml
└── README.md
```

## Root files

| File | Responsibility |
|---|---|
| `.env.example` | Safe local environment template for PostgreSQL credentials, the JWT signing secret, and the allowed browser origin. Copy it to `.env`; never commit the real secret. |
| `.gitignore` | Excludes secrets, IDE state, Java/Node build output, test reports, and machine-specific benchmark measurements while retaining the empty results directory. |
| `docker-compose.yml` | Runs pinned PostgreSQL, Redis, Kafka KRaft, backend, and frontend containers. Health conditions ensure the backend waits for infrastructure. Named volumes preserve database and Redis data. |
| `README.md` | Primary setup, architecture, API, security, test, benchmark, scope, and metric-status handoff. |

## Backend build and container files

| File | Responsibility |
|---|---|
| `backend/pom.xml` | Defines Java 17 and Spring Boot 4.1; web, validation, security, JPA, Redis, Kafka, Flyway, PostgreSQL, OpenAPI, JWT, testing, Testcontainers, and JaCoCo dependencies. The `coverage-gate` profile enforces the 85% target only when explicitly selected. |
| `backend/mvnw` | POSIX Maven Wrapper launcher. It downloads the declared Maven distribution when Maven is absent. |
| `backend/mvnw.cmd` | Windows Maven Wrapper launcher used by the documented PowerShell commands. |
| `backend/.mvn/wrapper/maven-wrapper.properties` | Pins wrapper script behavior and Maven 3.9.11's download URL. |
| `backend/Dockerfile` | Multi-stage build: Maven/JDK compiles the executable jar; a smaller Java 17 runtime image runs it as an unprivileged user. |

## Backend application and shared infrastructure

| File | Important contents |
|---|---|
| `BankingApplication.java` | Application entry point. Enables Spring Boot component discovery and scheduled outbox polling. |
| `shared/ApiException.java` | Domain-aware exception carrying an HTTP status and stable machine-readable error code. Factory methods standardize bad request, conflict, forbidden, and not-found responses. |
| `shared/GlobalExceptionHandler.java` | Converts expected domain, validation, and authorization failures into sanitized `ProblemDetail` responses. The catch-all response does not leak exception or database details. |
| `shared/Hashing.java` | SHA-256 helper used for canonical idempotency-request hashes and stored refresh-token hashes. |
| `shared/OpenApiConfig.java` | Supplies API title, version, description, and bearer-JWT security scheme for generated OpenAPI documentation. |
| `shared/PageResponse.java` | Stable API pagination record that prevents Spring Data implementation details from leaking into JSON. |
| `shared/RateLimiter.java` | Redis fixed-window counters. It throws 429 over limit. Authentication and transfer calls use fail-closed behavior; noncritical beneficiary creation can fail open if Redis is unavailable. |
| `shared/DemoDataInitializer.java` | Idempotently creates an administrator, funded customer/recipient accounts, a beneficiary, and an initial transfer when demo data is enabled and the user table is empty. It temporarily relaxes the beneficiary-age rule only for the seed transfer. |

## Authentication and authorization package

| File | Important contents |
|---|---|
| `auth/UserAccount.java` | JPA user entity and Spring Security `UserDetails`. Stores email, BCrypt hash, full name, enabled state, creation time, and `CUSTOMER`/`ADMIN` role. |
| `auth/UserRepository.java` | User lookup by case-insensitive email plus duplicate-email checks. |
| `auth/RefreshToken.java` | Persistent refresh-session record. Stores only a token hash, expiry, revocation, replacement-ready timestamps, and owning user. |
| `auth/RefreshTokenRepository.java` | Looks up a refresh token by its SHA-256 hash. |
| `auth/AuthDtos.java` | Validated registration/login commands and deliberately small user/access-token responses. Password policy is applied at the API boundary. |
| `auth/JwtService.java` | Creates short-lived HMAC-signed access JWTs and validates signature, subject, expiry, and token purpose before authentication. |
| `auth/JwtAuthenticationFilter.java` | Reads `Authorization: Bearer`, validates it, reloads the current user, and populates the stateless Spring Security context. Invalid tokens do not expose parser details. |
| `auth/AuthService.java` | Registers customers with zero-balance savings accounts, authenticates BCrypt credentials, issues access/refresh pairs, rotates refresh tokens, and revokes logout sessions transactionally. |
| `auth/AuthController.java` | Exposes register, login, refresh, logout, and profile routes. Applies Redis limits and writes the opaque refresh token to an HTTP-only, same-site cookie scoped to auth routes. |
| `auth/SecurityConfig.java` | Configures BCrypt cost 12, DAO authentication, stateless JWT security, public documentation/health/auth routes, admin route protection, method security, and restricted credentialed CORS. |

## Accounts and beneficiaries

| File | Important contents |
|---|---|
| `account/BankAccount.java` | INR savings-account aggregate with decimal balance, immutable identity, creation time, and optimistic `@Version`. Debit and credit mutations are package-controlled through services. |
| `account/AccountRepository.java` | User/account-number queries and the native ordered `FOR UPDATE` lookup used to lock both transfer accounts. |
| `account/AccountService.java` | Creates unique internal account numbers, enforces ownership, lists safe account views, and contains the demo-only balance seeding operation. |
| `account/AccountController.java` | Authenticated `GET /api/v1/accounts` endpoint scoped to the current user. |
| `beneficiary/Beneficiary.java` | Owned destination-account reference with nickname, creation time, and `ACTIVE`/`DELETED` lifecycle. Delete is a soft state change. |
| `beneficiary/BeneficiaryRepository.java` | Active-owner lookup, duplicate destination detection, and ordered customer list queries. |
| `beneficiary/BeneficiaryService.java` | Resolves internal destination accounts, prevents self-beneficiaries and duplicates, verifies ownership, and performs create/rename/delete operations. |
| `beneficiary/BeneficiaryController.java` | Beneficiary REST CRUD with validation and Redis creation throttling. |

## Transfers and ledger

| File | Important contents |
|---|---|
| `transfer/Transfer.java` | Transfer aggregate containing source, destination, beneficiary, amount, status, reference, idempotency key, canonical request hash, rejection reason, and timestamps. |
| `transfer/TransferDtos.java` | Validated transfer command (`amount >= 0.01`, two decimal places) and public transfer response including replay status. |
| `transfer/TransferRepository.java` | Idempotency lookup, owned history/detail queries, velocity counts, and completed daily-total aggregation. |
| `transfer/TransferService.java` | Core transaction boundary. It performs idempotency resolution, beneficiary validation, ordered row locks, ownership checks, fraud evaluation, balance mutation, ledger posting/invariant check, audit/outbox writes, and synchronous benchmark projection. |
| `transfer/TransferController.java` | Requires `Idempotency-Key`, applies transfer rate limiting, validates input, converts a concurrent unique-key collision into an original-response replay, and exposes paginated history/detail routes. |
| `ledger/LedgerEntry.java` | Immutable posting entity with transfer, account, direction, amount, currency, and creation time. The Java API exposes no mutation methods after construction. |
| `ledger/LedgerRepository.java` | Persists postings and loads both entries for a transfer. |
| `ledger/LedgerService.java` | Writes one debit plus one credit and verifies count and equal totals before the surrounding transaction may commit. |

## Fraud package

| File | Important contents |
|---|---|
| `fraud/FraudRule.java` | Typed rule configuration entity. The enum is the safe rule catalog: `MAX_AMOUNT`, `VELOCITY_COUNT`, `DAILY_TOTAL`, and `MIN_BENEFICIARY_AGE_MINUTES`. |
| `fraud/FraudDecision.java` | Durable `ALLOW`/`REJECT` result linked to a transfer with the matched rule names and timestamp. |
| `fraud/FraudRepositories.java` | Package-private rule and decision repositories; keeping them package-private prevents other modules from bypassing `FraudService`. |
| `fraud/FraudService.java` | Evaluates enabled rules synchronously against amount, transfer history, and beneficiary age; validates administrator threshold/window updates; records and pages decisions. |

## Audit and notification packages

| File | Important contents |
|---|---|
| `audit/AuditEvent.java` | Append-oriented audit entity containing actor, event/aggregate type, aggregate and correlation IDs, safe details, and timestamp. |
| `audit/AuditService.java` | Creates audit rows and supplies newest-first pages for administrators. Its repository is package-private in the same source file. |
| `notification/Notification.java` | In-app notification entity keyed to the producing event and current read timestamp. |
| `notification/NotificationService.java` | Creates event notifications, lists a user's notifications, and enforces ownership when marking them read. Its repository is package-private in the same source file. |
| `notification/NotificationController.java` | Authenticated list and mark-read endpoints. |

## Outbox and Kafka reliability package

| File | Important contents |
|---|---|
| `outbox/EventEnvelope.java` | Versioned wire contract: event ID/type, aggregate ID, correlation ID, occurrence time, schema version, user ID, and payload. |
| `outbox/OutboxEvent.java` | Database outbox entity with `PENDING`, `PUBLISHED`, or `FAILED` state, attempt count, timestamps, terminal error, envelope conversion, and administrator retry reset. |
| `outbox/ProcessedEvent.java` | Consumer inbox/deduplication entity with the composite `(event_id, consumer_name)` key. |
| `outbox/OutboxRepositories.java` | Package-private outbox, processed-event, and dead-letter repositories. The poll query uses `FOR UPDATE SKIP LOCKED LIMIT 50`, so multiple pollers claim disjoint batches. |
| `outbox/OutboxService.java` | Adds outbox rows inside business transactions and exposes paged status, failed count, and manual retry operations. |
| `outbox/OutboxPublisher.java` | Async-profile scheduled poller. Locks pending rows, builds envelopes, waits for Kafka send acknowledgement, and records attempts, publish time, or terminal failure. |
| `outbox/BankingEventConsumer.java` | Kafka listener that optionally injects benchmark failures and delegates business effects to the idempotent projector. |
| `outbox/EventProjector.java` | Transactionally checks the processed-event key, writes an in-app notification and event audit, then records completion. Redelivery sees the key and becomes a no-op. |
| `outbox/KafkaErrorConfig.java` | Configures three bounded retries with fixed backoff and routes exhausted records to a matching `.DLT` topic/partition. |
| `outbox/BenchmarkFailureInjector.java` | Exists only in the `benchmark` profile and throws every configured Nth consumption attempt to exercise retries and DLT behavior. |
| `outbox/DeadLetterEvent.java` | Durable exhausted-consumer record containing the original event envelope, DLT coordinates/error, receipt/retry timestamps, status, and retry count. |
| `outbox/DeadLetterService.java` | Monitors the Kafka `.DLT`, idempotently captures records for administrators, pages failures, and republishes an explicitly selected event to the original topic. |

## Administration

| File | Important contents |
|---|---|
| `admin/AdminController.java` | Role-protected endpoints for listing/updating fraud rules, viewing fraud decisions/audit/outbox/DLT pages, counting failures, and retrying a failed producer or consumer event. |

## Backend configuration and migrations

| File | Responsibility |
|---|---|
| `backend/src/main/resources/application.yml` | Production-shaped defaults and environment overrides for PostgreSQL, JPA schema validation, Redis, Kafka serializers/group, Actuator, JWT lifetimes, CORS, cookie security, outbox batching/retries, processing mode, and demo data. |
| `backend/src/main/resources/application-test.yml` | Disables demo data and supplies a test-only signing secret while retaining schema validation. |
| `db/migration/V1__initial_schema.sql` | Creates all tables, keys, unique idempotency/deduplication constraints, monetary checks, and indexes using SQL shared by PostgreSQL and the lightweight context test. |
| `db/migration/V2__default_fraud_rules.sql` | Inserts the four typed, administrator-editable default fraud policies. |
| `db/migration/V3__dead_letter_events.sql` | Creates the durable administrator-visible dead-letter inbox with source coordinates, errors, status, and replay audit fields. |
| `db/vendor/postgresql/V4__immutable_balanced_ledger.sql` | PostgreSQL-only database enforcement: blocks ledger updates/deletes and uses a deferred constraint trigger to require exactly two equal debit/credit postings per transfer at commit. |

## Backend tests

| File | What it proves |
|---|---|
| `account/BankAccountTest.java` | Exact `BigDecimal` debit/credit arithmetic and INR balance behavior. |
| `auth/JwtServiceTest.java` | Valid token round trip and rejection of expired access tokens. |
| `ledger/LedgerServiceTest.java` | Exactly two postings and balanced debit/credit totals. |
| `shared/HashingTest.java` | Deterministic SHA-256 output and input sensitivity used by idempotency and refresh sessions. |
| `transfer/TransferTest.java` | Transfer status transitions and completed/rejected state fields. |
| `ContextSmokeTest.java` | Boots every module against migrated H2 PostgreSQL mode with external listeners/demo data disabled; catches dependency, bean, and JPA/Flyway mismatches. |
| `DatabaseMigrationTest.java` | Docker-gated Testcontainers check that Flyway and Hibernate validation succeed against real PostgreSQL 17. |
| `TransferConcurrencyIntegrationTest.java` | Docker-gated concurrent real-PostgreSQL transfers sharing two accounts; proves no negative/lost balance, value conservation, two postings per completed transfer, and same-key replay. |

## Frontend build and deployment files

| File | Responsibility |
|---|---|
| `frontend/package.json` | Pins React, Router, TypeScript, Vite, Vitest, Testing Library, and Playwright plus build/test/e2e scripts and the Node engine. |
| `frontend/package-lock.json` | Reproducible complete npm dependency graph used by `npm ci`. |
| `frontend/tsconfig.json` | TypeScript project references for browser and tooling configurations. |
| `frontend/tsconfig.app.json` | Strict browser/React compilation settings and included source tree. |
| `frontend/tsconfig.node.json` | Strict Node/tooling compilation settings for Vite configuration. |
| `frontend/vite.config.ts` | React plugin, development API proxies, and jsdom/Vitest setup. |
| `frontend/index.html` | Single-page application document, metadata, fonts, and React mount node. |
| `frontend/Dockerfile` | Reproducible Node 24 `npm ci` build followed by static Nginx runtime. |
| `frontend/nginx.conf` | Serves the SPA with history fallback and reverse-proxies `/api` calls to the backend container. |
| `frontend/playwright.config.ts` | Chromium browser-test base URL, tracing, retry, and report configuration. |

## Frontend application files

| File | Important contents |
|---|---|
| `src/main.tsx` | React entry point, router, authentication provider, and global CSS bootstrap. |
| `src/App.tsx` | Public login/signup routes, session-restoring loading state, protected dashboard route, and fallback navigation. |
| `src/AuthContext.tsx` | Keeps the access token only in memory, restores via the refresh cookie, supplies login/register/logout, and synchronizes the centralized API client. |
| `src/api.ts` | Fetch wrapper with JSON/problem parsing, credentials, bearer injection, one automatic refresh-and-retry, and normalized errors. |
| `src/types.ts` | Shared TypeScript contracts for users, accounts, beneficiaries, transfers, notifications, pages, and fraud rules. |
| `src/vite-env.d.ts` | Vite's browser type declarations. |
| `src/pages/AuthPage.tsx` | Shared polished login/signup screen, client constraints, demo defaults, busy state, and server error display. |
| `src/pages/Dashboard.tsx` | Responsive shell and role-aware navigation; administrators alone receive the Operations section. |
| `src/sections/Overview.tsx` | Loads accounts and recent transfers, totals balances, and renders account/transaction summaries. |
| `src/sections/Beneficiaries.tsx` | Lists internal beneficiaries and provides validated add, rename, and delete interactions. |
| `src/sections/TransferForm.tsx` | Loads eligible accounts/beneficiaries, generates one UUID idempotency key per submission, blocks double-clicks, displays rejection/completion, and rotates the key only after a response. |
| `src/sections/History.tsx` | Paginated transaction history with status and detail presentation. |
| `src/sections/Notifications.tsx` | Loads in-app notifications and marks unread items through the ownership-protected API. |
| `src/sections/AdminPanel.tsx` | Administrator controls for typed fraud rules plus fraud decisions, audit, outbox failure, and consumer dead-letter inspection/retry. |
| `src/styles.css` | Complete responsive visual system: palette, typography, shell, cards, forms, status states, tables, mobile layout, focus visibility, and reduced-motion behavior. |
| `src/test/setup.ts` | Installs DOM matchers and browser API stubs used by Vitest. |
| `src/test/App.test.tsx` | Component-level protected-route/session behavior test with mocked API calls. |
| `e2e/banking.spec.ts` | Browser workflows for customer login/transfer navigation and administrator fraud/outbox inspection. Requires a running seeded stack. |

## Benchmarks and documentation

| File | Responsibility |
|---|---|
| `benchmarks/k6/transfers.js` | Parameterized constant-VU load generator for normal, duplicate-key, shared-account contention, and insufficient-funds requests. Emits raw JSON plus an environment/latency/throughput/error Markdown report. |
| `benchmarks/README.md` | Commands, scenario caveats, sync/async comparison method, failure-injection method, and the rule that targets are not achieved metrics. |
| `benchmarks/results/.gitkeep` | Retains the otherwise-empty output directory without committing machine-specific measurements. |
| `docs/FILE_GUIDE.md` | This exhaustive ownership and data-flow guide. |
| `docs/INTERVIEW_QA.md` | Defensible project-specific interview questions and answers, including how to discuss unmeasured targets honestly. |

## Authentication flow

1. `AuthPage` calls `AuthContext`, which uses `api.ts` to post registration or login credentials.
2. `AuthController` applies a Redis/IP limit and validates the DTO.
3. `AuthService` either creates the customer plus zero-balance account or authenticates through BCrypt.
4. `JwtService` signs the short-lived access token. `AuthService` creates a random refresh token but persists only its hash.
5. The controller returns the access JWT in JSON and the refresh secret in an HTTP-only cookie. The UI stores the JWT in React memory, never local storage.
6. On reload, `AuthContext` posts the cookie to `/refresh`. The old database token is revoked and a new refresh/access pair is issued.
7. `JwtAuthenticationFilter` validates access requests and loads the current user. Spring Security then applies authenticated/admin boundaries.

## Successful transfer flow

1. `TransferForm` generates a UUID idempotency key and disables repeat submission while the request is active.
2. `TransferController` enforces the Redis transfer limit and passes authenticated user ID, header, and validated command to `TransferService`.
3. The service hashes canonical business fields and checks `(user, key)`. An identical prior command returns its original result; a different hash returns 409.
4. The beneficiary is loaded as active and owned. Source and destination UUIDs are sorted before `AccountRepository.lockAllByIdOrdered` obtains row locks.
5. Ownership, self-transfer, precision, synchronous fraud rules, and balance are checked while the database transaction is open.
6. Both balance aggregates change; `Transfer` becomes completed; `LedgerService` adds equal debit and credit entries and verifies them.
7. Fraud allow decision, business audit row, and `OutboxEvent` are persisted in that same transaction. Any exception rolls back all of them.
8. The response returns after database commit. Notification delivery is not on the payment latency path in async mode.

## Rejected transfer and concurrent duplicate flows

A fraud match creates a rejected transfer, rejection decision, audit event, outbox event, and eventual in-app notification without touching account balances or ledger. Insufficient funds raises a controlled error and rolls back because there is no durable transfer to report as completed.

Two first-time requests with the same key may both pass the early lookup. The database unique constraint selects one winner. `TransferController` catches the losing unique-key collision after rollback and calls the read-only replay method. Matching content returns the committed original; changed content gets 409.

## Outbox and Kafka flow

1. `OutboxService.add` writes a version-1 event row beside the transfer transaction.
2. `OutboxPublisher` periodically selects up to 50 pending rows with `FOR UPDATE SKIP LOCKED` and publishes envelopes keyed by transfer ID, preserving per-transfer Kafka ordering.
3. A broker acknowledgement marks the row published. A failure increments attempts, stores a sanitized error, and eventually changes the row to `FAILED` for administrators.
4. `BankingEventConsumer` receives with at-least-once semantics. Kafka retry policy performs three bounded retries and then publishes to `<topic>.DLT`.
5. `EventProjector` checks its composite processed-event key, creates notification and event audit, and inserts the key in one transaction. A redelivery becomes a no-op.
6. `DeadLetterService` consumes the DLT into a durable database inbox. Administrators see failed producer rows and exhausted consumer records, and can explicitly retry either stage. Benchmark-only failure injection is impossible unless the `benchmark` Spring profile is active.

## Why the modular monolith is extraction-ready

Controllers depend on their application services, domain repositories remain within packages, and cross-cutting asynchronous communication uses a versioned envelope. This gives one local database transaction for financial correctness today. If scale or team ownership later justifies services, notifications/audit can move first because they already consume contracts; ledger and transfer should remain together until a stronger distributed consistency design exists.
