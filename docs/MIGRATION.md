# Spring Boot to Express migration

## Preserved

The React/TypeScript UI, PostgreSQL table definitions and ledger triggers, demo credentials and balances, INR-only scope, REST routes/fields, fraud defaults, JWT/refresh session model, Redis limits, Kafka topic names and consumer groups, outbox/retry/DLT workflows, Docker service names/ports/volumes, and k6 scenarios remain in place.

## Replacements

| Before | After |
|---|---|
| Java 17 / Spring Boot | Node.js 24 / Express 5 |
| Maven / executable JAR | npm lockfile / ES modules |
| JPA repositories | Parameterized node-postgres queries |
| Spring transactions | One pg client with explicit BEGIN/COMMIT/ROLLBACK |
| BigDecimal | Integer paise with BigInt and lossless numeric JSON |
| Spring Security | Express authentication/role/ownership middleware |
| Spring Kafka | KafkaJS producer, consumers, retry/DLT handlers |
| Spring Data Redis | node-redis with an atomic Lua counter |
| Flyway runtime | Checked Node migration runner adopting original Flyway history |
| JUnit / Testcontainers / JaCoCo | Node test runner, Supertest, real PostgreSQL schema-isolated tests |

## Cutover

1. Back up the existing database and retain the old application revision for rollback planning.
2. Stop the Java backend. Keep PostgreSQL, Kafka, Redis, and their data.
3. Keep the JWT secret and infrastructure credentials. Configure Node using the root .env file.
4. Run npm ci and npm run migrate in backend, or rebuild with Docker Compose.
5. Check readiness, login/refresh, accounts, beneficiary management, a transfer/replay, and admin operations.
6. Check outbox publication and notification projection against the real broker; inspect and replay failed events as needed.

Never use docker compose down -v as a migration step. Do not run both backend generations against the same event consumers during cutover. Unknown schema history or checksum mismatches require investigation, not bypassing the migration guard.

## Compatibility details

- The SQL files are unchanged; line endings do not affect the migration checksums.
- Existing refresh-token SHA-256 hashes and BCrypt passwords work without conversion.
- Request hashes retain the original UUID/amount/reference canonicalization.
- The Kafka JSON envelope retains eventId, eventType, aggregateId, correlationId, occurredAt, schemaVersion, userId, and payload.
- The topic remains banking.transaction-events.v1 and the DLT remains banking.transaction-events.v1.DLT.
- The main group remains banking-platform; the DLT monitor remains banking-dlt-monitor.
- The projector deduplication name remains notification-audit-projector.
- Account version columns still participate in guarded updates.
- Empty successful delete/read/retry actions return 204; the React client already supports this.
- Readiness and Swagger URLs stay the same, but they are Express endpoints rather than Spring Actuator/Springdoc.

## Verification boundary

The local migration checks use real PostgreSQL for concurrency, constraints, migration adoption, auth, API workflows, fraud, event persistence, and seeding. Kafka sends and Redis calls are controlled in those tests. Run the full Compose stack and browser workflows before treating broker connectivity, deployment health, or performance targets as verified.

An opt-in live service suite is available through npm run test:infrastructure in backend. Supply TEST_DATABASE_URL, TEST_KAFKA_BROKERS, and TEST_REDIS_URL. It creates isolated database schemas, Kafka topics/groups, and Redis keys, then checks outbox publication, exhausted retries, DLT replay/deduplication, and atomic rate-limit expiry. These live tests were not run in the migration environment.
