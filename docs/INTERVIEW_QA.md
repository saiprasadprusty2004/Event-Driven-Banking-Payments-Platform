# Project Interview Questions and Defensible Answers

These answers describe the Node/Express implementation. Distinguish verified tests from unmeasured performance targets.

## Architecture

### 1. What does the project do?

It is an INR-only internal banking platform with an Express/Node.js backend and React client. PostgreSQL owns financial state. Transfers combine idempotency, account locks, fraud decisions, double-entry ledger entries, audits, and a transactional outbox. Kafka projects notifications and event audits after commit. Redis supplies rate limits.

### 2. Why a modular monolith?

One deployable backend keeps a transfer and its ledger in one PostgreSQL transaction. Separate auth, banking, transfer, fraud, event, and shared modules keep responsibilities clear without adding distributed transaction costs. The event envelope permits future extraction if there is a concrete scaling need.

### 3. What changed in the stack migration?

Spring controllers became Express routes; JPA repositories became parameterized pg queries; Spring transactions became an explicit transaction helper; Spring Kafka became KafkaJS; Redis operations use node-redis. The existing React UI, PostgreSQL business schema, Kafka topics, JSON contract, and workflows stayed in place.

### 4. How does asynchronous JavaScript affect transactions?

An await does not make a sequence atomic. BEGIN, every transactional query, and COMMIT/ROLLBACK must use the same checked-out pg client. Calling pool.query partway through a transaction could run on another connection and break atomicity. The helper releases the client in finally.

### 5. Why not calculate balances with JavaScript numbers?

Binary floating-point cannot represent every decimal amount exactly. The domain converts amounts to BigInt paise and PostgreSQL stores NUMERIC(19,2). Lossless JSON parsing retains large incoming numbers and serialization keeps numeric API responses. The existing UI still uses JavaScript numbers for display, so its extreme-value display precision is separate from backend accounting precision.

## Transfers and concurrency

### 6. Where is the transaction boundary?

createTransfers.execute opens a transaction and calls executeTransfer. Idempotency resolution, fraud evaluation, balances, transfer status, ledger, fraud decision, audit, and outbox all succeed or roll back together. Demo seeding can call the same transactional business function with its existing client.

### 7. What isolation level is used?

PostgreSQL READ COMMITTED with explicit locks. A transaction-scoped customer advisory lock serializes that customer's commands, including fraud history across multiple source accounts. Account rows use FOR UPDATE in UUID order. This prevents common opposing-transfer deadlocks and balance races without globally choosing SERIALIZABLE.

### 8. Why retain the account version column?

The transfer updates require the version observed under the row lock and increment it. Locks provide the primary serialization; the version check catches stale updates in this code path. Other SQL writers must also follow the version/locking convention.

### 9. What is idempotency here?

A unique user/key pair identifies a command. Its SHA-256 hash includes source account, beneficiary, normalized amount, and reference. Same key and hash returns the existing result; a different hash returns 409. The customer lock handles concurrent duplicates, and the original database unique constraint remains a final safeguard.

### 10. Does an insufficient-funds error create a transfer?

No. It aborts the transaction before financial records commit. Fraud rejection is different: it commits a REJECTED transfer with decision, audit, and event, but no balance changes or ledger postings.

### 11. What does double entry mean here?

Each completed internal transfer creates a source debit and destination credit of the same INR amount. PostgreSQL prevents modifications/deletions of ledger entries and defers the two-balanced-posting check until commit. The application supplies the correct account/direction/amount relationship; the trigger alone is not a full accounting/reconciliation system.

### 12. How was concurrency tested?

The PostgreSQL suite submits 50 concurrent transfers, verifies conserved balances and two balanced postings per transfer, races duplicate keys, performs opposite-direction transfers, and races withdrawals against insufficient funds. These tests verify the exercised invariants; they are not a 500-user throughput benchmark.

## Fraud

### 13. Why is fraud synchronous?

Fraud decides whether funds may move. Sending that decision only after committing money would require reversals or holds, which are outside this project's scope.

### 14. Which rules exist?

Maximum transfer amount, number of attempts in a rolling window, completed amount per UTC day, and minimum beneficiary age. Attempts include persisted rejected transfers for velocity; the daily total includes completed transfers only.

### 15. How are concurrent fraud decisions made consistent?

The customer advisory lock ensures another transfer for the same user cannot slip between history evaluation and commit, even from another source account. Rule changes are database updates; a transaction uses the enabled rule rows it reads. This is a portfolio rule engine, not a trained fraud model.

## Kafka and reliability

### 16. Why use an outbox?

Publishing directly around a database commit can leave either a committed transfer without an event or an event describing a rolled-back transfer. The outbox records publication intent in the financial transaction and publishes it afterward.

### 17. How are multiple publishers coordinated?

The poller selects up to 50 pending rows with FOR UPDATE SKIP LOCKED and holds the rows while publishing and recording results. Separate workers can claim separate batches. Network calls inside this transaction consume a pool connection, so batch size, timeouts, and worker count need monitoring.

### 18. Is delivery exactly once?

No. If Kafka acknowledges a send and the database publication-status commit fails, the event can be sent again. Delivery is at least once. The processed-event unique key and atomic projection make the notification/audit effects effectively once for a stable event ID.

### 19. How does projection deduplication work?

The consumer inserts the event ID plus notification-audit-projector name with ON CONFLICT DO NOTHING. If it wins the claim, it writes the notification and event audit in the same transaction. A failure rolls back the claim too, permitting a later delivery to retry.

### 20. What happens after a consumer error?

It retries three times after the initial attempt, then awaits Kafka acknowledgment of a DLT publication before returning. The DLT monitor stores the envelope and delivery metadata in PostgreSQL. If DLT publication itself fails, the handler throws so the source offset is not treated as successfully handled.

### 21. What does administrator replay do?

It republishes the stored envelope with the same event ID and increments durable replay state. The database update follows broker acknowledgment. Publication and that update are not distributed-transaction atomic, so repeated replay remains possible and deduplication is still required.

### 22. How can failures be tested?

APP_PROFILE=benchmark enables APP_FAILURE_INJECTION_EVERY_N. A value of 1 forces every projection attempt to fail, driving events to the DLT. Restart with injection disabled and replay to verify recovery. Local service tests also exercise bounded retries, failed DLT sends, persistence, and deduplication with controlled producer doubles; these do not replace a real broker test.

## Security and APIs

### 23. How are tokens stored?

Short-lived HMAC access JWTs stay in frontend memory. A random refresh token is sent in an HttpOnly, SameSite=Strict cookie scoped to /api/v1/auth; PostgreSQL stores only its SHA-256 hash. Production should use HTTPS and secure cookies.

### 24. Why lock refresh-token rotation?

Without a row lock, simultaneous refreshes could both observe the old token as active and each create a new token. FOR UPDATE serializes that check and revocation; exactly one concurrent use succeeds.

### 25. How are authorization and ownership enforced?

Express verifies the signature/expiry, reloads the enabled user, and uses the database role for admin authorization. Queries constrain customer-owned data. Transfers verify source ownership and active beneficiary ownership. A user cannot acquire admin access by editing frontend state or a JWT payload.

### 26. How does Redis failure behavior differ by route?

Authentication and transfer rate limits fail closed with 503. Beneficiary creation can fail open. Lua updates count and expiry atomically. The fixed windows and their original limits are retained. Behind a reverse proxy, client-IP trust must be configured explicitly and narrowly.

### 27. How are errors handled?

Express 5 forwards rejected async handlers to centralized error middleware. Expected failures return stable status/code/detail problem JSON. Unexpected errors are logged on the server and returned as a generic error without leaking database internals.

## Migration and verification

### 28. How is existing data preserved?

The original four SQL migrations are retained unchanged. The runner validates existing Flyway versions/scripts/checksums, records their adoption in a separate Node history table, and applies only missing scripts. It refuses unknown schemas or modified installed migrations. Cutover should follow a backup and stop the old application.

### 29. What remains compatible?

API paths/fields, BCrypt hashes, refresh tokens, canonical idempotency hashes, old HMAC JWTs with the same secret, Kafka topic/group defaults, event envelopes, database records, React pages, and k6 requests. Empty mutation routes now use the 204 response already supported by the frontend.

### 30. Which claims can be defended?

The documented unit/API and PostgreSQL integration tests passed for this migration, along with the React test/build. Live Kafka/Redis behavior, Docker builds, load throughput, and latency improvements require their own runs. A coverage result is scoped to the modules actually exercised, not proof that all deployment paths work.

### 31. What remains outside scope?

External payment rails, real settlement/reconciliation, cards, foreign exchange, KYC, email/SMS, manual fraud review, and production-grade distributed operations. The project demonstrates internal money-movement patterns without claiming to be a deployable regulated banking product.
