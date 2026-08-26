# Project Interview Questions and Defensible Answers

These answers describe what this repository actually does. Adapt the wording to your own voice, and replace target metrics only after you can show the generated report and explain the test environment.

## A concise project introduction

### 1. Tell me about this project.

I built an INR-only internal banking platform as a Spring Boot modular monolith with a React client. The main engineering focus is correct money movement under retries and concurrency. A transfer uses an idempotency key, locks both PostgreSQL account rows in deterministic order, evaluates fraud synchronously, updates balances, writes a double-entry ledger, and stores an audit plus outbox event in one transaction. A poller publishes the outbox event to Kafka, and an idempotent consumer creates notifications and audit projections. Redis provides rate limits, while PostgreSQL remains the financial source of truth.

### 2. Why is this stronger than a basic CRUD banking project?

CRUD alone does not address duplicate requests, concurrent withdrawals, partial database/event failure, redelivery, or accounting invariants. This project makes those failure modes explicit through idempotency hashes, row locks, optimistic versions, database constraints, double-entry postings, a transactional outbox, processed-event deduplication, retries/DLTs, and concurrency/load tests.

### 3. What is the scope?

Version 1 supports only INR and transfers between accounts inside the platform. It does not claim to implement UPI/NEFT/IMPS rails, cards, foreign exchange, KYC, reconciliation with external institutions, or real fraud-model scoring. In-app notifications are the only delivery channel.

## Architecture and Spring

### 4. Why a modular monolith instead of microservices?

A transfer and its ledger need a strong local transaction. A modular monolith gives simple deployment, one PostgreSQL transaction, and less operational overhead while the project is small. Packages define explicit domains, and post-commit consumers use a versioned envelope, so notifications or audit can be extracted later. Starting with microservices would add distributed transactions and network failure without a demonstrated scaling or ownership need.

### 5. What makes the package structure modular?

The backend is split into auth, account, beneficiary, transfer, ledger, fraud, outbox, notification, audit, admin, and shared infrastructure. Controllers call application services; repository access is generally kept within the responsible package. The transfer service coordinates domain services but does not expose persistence objects directly to the UI.

### 6. Where is the main transaction boundary?

`TransferService.execute` is annotated `@Transactional`. Idempotency resolution, account locks, balance mutations, transfer state, both ledger entries, fraud decision, business audit, and outbox insert are committed together. An unchecked exception causes Spring to roll the entire unit back.

### 7. Why put `@Transactional` on the service rather than controller?

The service owns the business use case and can be invoked from REST, demo seeding, or tests with identical guarantees. Controllers should handle transport concerns such as headers, authentication principals, validation, and HTTP mapping—not define financial atomicity.

### 8. What transaction isolation level do you use?

I use PostgreSQL's default `READ COMMITTED` plus explicit `FOR UPDATE` locks on the affected account rows. That is narrower and easier to reason about than globally raising isolation to serializable. Aggregated fraud history can still change concurrently, so an institution requiring a strict global velocity ceiling would need a dedicated locked counter/bucket or serializable retry strategy.

### 9. What does rollback protect here?

It prevents a state where one balance changed without the other, a transfer exists without balanced postings, or money committed without an outbox intent. Kafka publication occurs after the transaction through the outbox poller, so a broker outage cannot cause the financial transaction itself to be half-committed.

## Concurrency and idempotency

### 10. How do you prevent lost updates and overdrafts?

The service sorts source and destination UUIDs and locks both rows with `SELECT ... FOR UPDATE`. It checks the source balance only after acquiring those locks. Competing transfers from the same account serialize at that point, so the second request sees the first request's committed balance. A database `balance >= 0` check is a final guard.

### 11. Why lock accounts in deterministic order?

Two opposite transfers could otherwise lock A then B and B then A, producing a deadlock cycle. Sorting IDs means every transaction asks for those rows in the same order. PostgreSQL can still detect unusual deadlocks, so production code should also make deadlock errors retryable, but deterministic ordering removes the common cycle.

### 12. Why use both pessimistic locks and optimistic `@Version`?

Pessimistic locks are the primary mechanism for transfer serialization. The version is defense in depth against a stale write from another code path that fails to take the expected lock. It also makes accidental detached-entity updates fail instead of silently overwriting a newer balance.

### 13. What is idempotency?

It means repeating the same logical command has the same business effect as executing it once. The API requires a client-generated `Idempotency-Key`, stores it per user with a hash of the command, and returns the original transfer for an identical replay without debiting again.

### 14. Why store a request hash as well as the key?

A key alone cannot distinguish a legitimate retry from accidental reuse for a different amount or beneficiary. I hash canonical source ID, beneficiary ID, normalized decimal amount, and reference. Same key plus same hash replays; same key plus different hash returns HTTP 409.

### 15. What happens if two identical first requests arrive simultaneously?

Both can initially see no row. The database unique constraint on `(user_id, idempotency_key)` chooses one commit. The losing request receives a data-integrity collision; the controller then reads and returns the winner's row if the hash matches. This makes the database, not an in-memory race check, the final arbiter.

### 16. Why is the idempotency key scoped to a user?

Two customers can independently generate the same random string without colliding. Within one customer's command namespace, reuse has precise meaning. Authentication also prevents one user from replaying another user's key.

### 17. Would Redis be a good idempotency store?

It can be a fast cache, but it should not be authoritative here. If Redis and PostgreSQL commit separately, a failure creates disagreement. The durable key, request hash, response state, and money mutation belong in the same PostgreSQL transaction.

## Money and double-entry ledger

### 18. Why use `BigDecimal` instead of `double`?

Binary floating point cannot represent many decimal fractions exactly. `BigDecimal` with scale two models INR minor units predictably. DTO validation limits two fractional digits, and `setScale(2, UNNECESSARY)` rejects rather than silently rounds an invalid command.

### 19. Explain the double-entry design.

Every completed transfer creates exactly two postings for the same amount and transfer ID: a debit to the source account and a credit to the destination. The ledger service checks equal totals, and PostgreSQL has a deferred commit-time constraint requiring exactly two balanced postings. Total value is conserved even though individual account balances change.

### 20. Why retain account balances if the ledger exists?

A current balance makes reads and balance checks efficient. The immutable ledger supplies an auditable movement history and a basis for reconciliation. In production I would continuously verify that materialized balances equal opening balance plus ledger postings, and alert on any mismatch.

### 21. How is ledger immutability enforced?

The entity is marked Hibernate `@Immutable`; its columns are non-updatable and it exposes no mutators. A PostgreSQL Flyway migration adds a trigger that rejects updates or deletes. That database enforcement matters because application-only conventions can be bypassed by future code or direct SQL.

### 22. Can a rejected transfer have ledger entries?

No. Fraud is evaluated before balance mutation/posting. A rejection persists the transfer attempt, matched rules, audit, and notification event but creates no debit or credit. Insufficient funds also produces no posting and the transaction rolls back.

### 23. What ledger invariants do you test?

No negative balances, no lost updates, source plus destination value conservation, exactly one transfer effect per idempotency key, two ledger rows per completed transfer, and equal debit/credit totals. The Docker-gated concurrency test uses real PostgreSQL because H2 would not validate actual row-lock behavior.

## Fraud rules

### 24. Why is fraud evaluation synchronous when the platform is event driven?

Fraud is a gate on whether money may move. If it ran after commit, the platform might notify that a suspicious transfer exists but could not prevent it. Notifications and secondary audit projection can be eventually consistent; authorization to post money cannot.

### 25. Which rules are implemented?

Maximum amount, completed transfer count in a rolling window, total completed amount since the UTC day boundary, and minimum beneficiary age in minutes. Administrators can enable rules and edit nonnegative typed thresholds; velocity also requires a positive window.

### 26. Why not let administrators enter arbitrary JSON expressions or scripts?

An enum-backed catalog is predictable, validated, reviewable, and testable. Arbitrary executable rules introduce injection risk, unstable performance, and difficult change control. A mature system could use a sandboxed rule engine, but only with schema/versioning, approval, observability, and deterministic execution controls.

### 27. What happens when multiple fraud rules match?

The transfer is rejected once, and all matched enum names are stored on the fraud decision and included in the safe rejection reason. No account or ledger mutation happens. The audit and notification give both operational and customer visibility.

### 28. Is the velocity rule perfectly strict under concurrency?

No. It queries recent committed transfers, so simultaneous transactions can evaluate before the others commit. The account locks constrain money movement but do not turn a historical aggregate into a strict global quota. For a hard ceiling I would lock a per-user/window counter row, use an atomic database counter, or use serializable transactions with retry.

## Transactional outbox and Kafka

### 29. What problem does the transactional outbox solve?

Without it, the service could commit money and fail before sending Kafka, or send Kafka and then roll back money. The outbox row is inserted in the same database transaction as the transfer. After commit, a separate poller repeatedly attempts delivery, so the intent cannot be lost because of a broker outage.

### 30. Does the outbox provide exactly-once delivery?

No. A producer can publish successfully and crash before marking the row published, causing a resend. The honest guarantee is at-least-once delivery. Effectively-once business effects come from idempotent consumers and unique processed-event keys.

### 31. How does the poller scale?

It selects up to 50 pending rows ordered by creation time using `FOR UPDATE SKIP LOCKED`. Multiple application instances can lock disjoint batches without processing the same row concurrently. Transfer ID is the Kafka key, preserving order for events of one transfer.

### 32. What is in the event envelope?

Event ID, event type, aggregate ID, correlation ID, occurrence timestamp, schema version, user ID, and payload. IDs support tracing/deduplication, occurrence time supports ordering analysis, and schema version supports contract evolution.

### 33. How is the consumer idempotent?

`EventProjector` uses `(event_id, consumer_name)` as a primary key. In one transaction it checks that key, creates the notification and audit projection, and inserts the processed record. Kafka redelivery sees the record and returns without duplicating effects. The notifications table also has a unique `(event_id, user_id)` constraint.

### 34. Explain retry and dead-letter handling.

The listener error handler performs three retries with fixed backoff. Exhausted records are published to a same-partition `.DLT` topic. Separately, outbox producer attempts are bounded; terminal rows become `FAILED`, appear in the administrator UI, and can be reset to pending.

### 35. What is the difference between an outbox failure and a consumer DLT record?

An outbox failure means the application could not successfully publish the database event to Kafka. A DLT record means Kafka received the event, but a consumer could not process it after retries. They are different stages and require different operational views and recovery procedures.

### 36. What would you improve in the current poller?

It waits for the Kafka acknowledgement while holding the database transaction and row locks. That keeps state transitions simple but can hold connections during broker latency. A production refinement could claim rows quickly using a lease/state transition, commit, publish outside the claim transaction, then conditionally mark success—with lease expiry, fencing, and idempotent retry to handle crashes.

### 37. How would you evolve event schemas?

Keep old fields backward compatible, increment `schemaVersion`, and make consumers understand both versions during a migration window. For larger systems I would use Avro/Protobuf plus a schema registry and compatibility checks. I would not silently change the meaning of an existing field.

## Redis and rate limiting

### 38. What is Redis used for?

Only rate-limit counters. It is not a balance, ledger, idempotency, or session source of truth. Losing Redis may affect admission control, but it cannot change committed financial state.

### 39. How does the limiter work?

It increments a bucket/subject key and sets the expiry on the first increment, implementing a simple fixed window. Registration is limited per IP, login per IP plus email, and beneficiary/transfer calls per authenticated user.

### 40. What happens if Redis is down?

Authentication limits fail closed, and transfer submission returns a controlled 503 because accepting unlimited attempts or money commands would be unsafe. Beneficiary creation is configured as lower risk and can fail open. In production I would add metrics, alerts, timeouts, and possibly a local emergency limiter.

### 41. What are the limitations of this rate limiter?

Fixed windows permit bursts at boundaries, `INCR` plus initial `EXPIRE` is two commands, and it does not coordinate tier-specific quotas. A Lua script would make increment/expiry atomic; a sliding-window or token-bucket algorithm would smooth bursts.

## JWT and API security

### 42. How are sessions secured?

Passwords use BCrypt cost 12. Access JWTs are short lived and kept only in browser memory. A 48-byte opaque refresh token is sent as `HttpOnly`, `SameSite=Strict`; only its SHA-256 hash is stored. Refresh revokes the old row and issues a new pair, limiting replay.

### 43. Why not store the access token in local storage?

JavaScript-readable persistent storage increases exposure to token theft during XSS. Memory limits persistence; after reload, the UI uses the HTTP-only refresh cookie to restore a session. XSS still matters for actions in the active page, so output safety and CSP remain important.

### 44. Why hash refresh tokens but not access tokens?

Refresh tokens are long-lived bearer secrets looked up server-side, so hashing limits damage from a database read. Access JWTs are self-contained and validated by signature/expiry; the server does not need to store them. Immediate access-token revocation would require a denylist or shorter lifetimes.

### 45. What authorization checks exist beyond roles?

Admin paths require the `ADMIN` role. Customer services also enforce object ownership: accounts must belong to the principal, beneficiaries must belong to their owner, history/detail is queried by user ID, and notifications can only be marked read by their owner. Role checks alone would not prevent horizontal access.

### 46. How are errors sanitized?

Expected failures use stable error codes and safe messages in `ProblemDetail`. Validation errors name invalid fields, while the catch-all returns a generic internal error without stack trace, SQL, token, or exception content. Server logs should receive a correlation ID and full exception in a production observability setup.

### 47. What security work remains before production?

HTTPS and secure cookies, external secret management and key rotation, stronger password/identity controls, MFA, CSRF analysis for cookie endpoints, content security policy, audit access policy, database/Kafka TLS and least privilege, refresh-token family reuse detection, dependency scanning, and real penetration/threat testing.

## Frontend and API design

### 48. How does the frontend prevent duplicate transfer clicks?

The form owns one UUID idempotency key and a busy flag. It returns immediately if already busy and disables the button during the request. More importantly, server-side idempotency remains authoritative because browser controls cannot prevent timeouts, retries, multiple tabs, or malicious clients.

### 49. How does session restoration work?

On application start, `AuthContext` calls `/auth/refresh` with credentials. If the cookie is valid, the server rotates it and returns an access JWT/user. The API client stores the JWT in memory and can perform one automatic refresh/retry after a 401.

### 50. How is the administrator UI protected?

The client hides the Operations route unless the user role is `ADMIN`, which improves usability. Security is actually enforced by Spring Security on `/api/v1/admin/**`; client-side route visibility is never treated as authorization.

## Testing, Docker, and metrics

### 51. What is your test strategy?

Small unit tests cover money arithmetic, JWT behavior, transfer state, hashes, and ledger balancing. A Spring context test runs migrations and validates all beans/JPA mappings. Docker-gated Testcontainers tests use PostgreSQL 17 for migrations and shared-account concurrency. Vitest covers React behavior, Playwright covers seeded customer/admin workflows, and k6 supplies repeatable load scenarios.

### 52. Why use Testcontainers instead of only H2?

H2 is useful for fast context wiring but it cannot prove PostgreSQL `FOR UPDATE SKIP LOCKED`, constraint triggers, lock scheduling, or exact dialect behavior. Tests that claim database concurrency guarantees must run against the same database family as production.

### 53. What does the concurrency test prove?

It starts real PostgreSQL, funds one account with INR 100, and submits 50 one-rupee transfers using 20 threads to the same destination. It asserts INR 50/50 ending balances, INR 100 conserved total, 50 transfers, and 100 ledger postings. It then verifies same-key/same-payload replay returns the original ID.

### 54. How do you test event failures?

The `benchmark` Spring profile can fail every Nth consumer attempt. Combined with Kafka retries, the DLT, processed-event uniqueness, administrator outbox views, and retry, this supports controlled failure/recovery experiments. The profile guard prevents exposing failure injection in the normal runtime.

### 55. Why Docker Compose?

It gives reviewers one reproducible topology for PostgreSQL, Redis, Kafka KRaft, backend, and the Nginx-served React build. Images and language dependencies are pinned. Compose is a development/demo deployment, not a substitute for production orchestration, backup, high availability, or secret management.

### 56. Did you achieve 500 concurrent requests with 100% ledger consistency?

The defensible answer until a recorded run exists is: “That is a target. I implemented the k6 500-VU scenario and real-PostgreSQL invariant checks, but I do not claim the number as achieved on this machine because Docker/k6 execution evidence has not been recorded. I would report the load-generator and server hardware, duration, request count, errors, final balances, and ledger reconciliation before using it on my resume.”

### 57. Did Kafka reduce latency by 35%?

Not yet as an achieved claim. The repository provides comparable `sync` and `async` processing modes that execute equivalent notification/audit work. The fair experiment holds data, fraud rules, VUs, duration, hardware, and warm-up constant, runs multiple samples, and compares p50/p95/p99 plus throughput and errors. Only the measured percentage belongs on the resume.

### 58. Did you achieve 99.9% event processing?

That is also a target until failure-injection results exist. I would calculate unique successfully projected event IDs divided by committed outbox event IDs after a defined recovery window, while separately reporting DLT and terminal outbox failures. Counting Kafka deliveries would be wrong because retries include duplicates.

### 59. Did you achieve 85% coverage?

The project has a JaCoCo report and an opt-in 85% gate. The honest answer is the actual number from the latest `verify` report. Coverage is useful for finding untested code, but it does not prove financial correctness; concurrency, database constraints, and invariant assertions matter more than a percentage alone.

### 60. What would you benchmark besides average latency?

p50/p95/p99 latency, throughput, error and rejection rates, connection-pool saturation, database lock wait/deadlock rate, Kafka publish/consumer lag, outbox age, Redis latency, CPU/memory, balance conservation, balanced posting count, unique event projection rate, retry counts, and recovery time after injected failure. Average alone hides tail behavior.

## Tradeoffs and future work

### 61. What are the biggest known limitations?

The fraud aggregate rules are not strict global counters under concurrency; outbox polling holds a database transaction during Kafka acknowledgement; the fixed-window limiter is basic; access-token revocation is expiry-based; audit details are simple strings; and the demo is single-region/single-currency. These are conscious portfolio-scope choices, not production banking claims.

### 62. What would you build next?

First I would complete measured Docker/k6 evidence and expand integration/security coverage. Then add reconciliation jobs, richer operational metrics/tracing, DLT replay with safeguards, refresh-token reuse detection, atomic Redis limiter scripts, database-level least privilege, and a proper event schema format. External payment rails would require a separate workflow with settlement, callbacks, reconciliation, and compensating states—not a small extension to internal transfers.

### 63. Which module would you extract first if needed?

Notification is the safest candidate because it already consumes committed events and does not authorize or post money. Audit projection could follow, although the original synchronous business audit should remain durable with the transaction. I would keep transfer, account balance, and ledger together until there is a proven reason and a carefully designed consistency model.

### 64. What production observability would you add?

Correlation IDs across HTTP/outbox/Kafka, structured logs without PII, Micrometer metrics for transfer outcomes/lock waits/outbox age/retries/DLT/consumer lag/rate limits, traces across producer/consumer boundaries, dashboards with SLOs, and alerts for ledger reconciliation failure or oldest pending event age. Financial invariants need direct alarms, not only generic CPU alerts.

## A good closing summary

The key design choice is that PostgreSQL owns financial truth and one transaction owns each transfer's balances, ledger, decision, audit, and publish intent. Kafka is deliberately at least once, so consumers are idempotent. Redis improves admission control but never owns money. The architecture is event driven where eventual consistency is acceptable and synchronous where correctness requires an immediate decision.
