# Repeatable benchmarks

Install k6 and start the complete Docker Compose stack. Run from the repository root:

```powershell
$env:SCENARIO='normal'; $env:VUS='50'; $env:DURATION='30s'; k6 run benchmarks/k6/transfers.js
```

Use `SCENARIO=duplicate`, `SCENARIO=insufficient`, or `SCENARIO=contention` for the other flows. For the insufficient-funds scenario, temporarily disable the maximum-amount fraud rule so the request reaches the balance check; `INSUFFICIENT_AMOUNT` defaults to `999999`. Set `VUS=500` only on a machine sized for that load. To compare processing modes, restart the backend once with `PROCESSING_MODE=sync` and once with `PROCESSING_MODE=async`, keeping all other variables identical. The generated JSON and Markdown files are ignored by Git because they are measurements from a specific machine.

Targets are 500 concurrent virtual users, 35% lower request latency in asynchronous mode, 99.9% eventually processed events during injected failure tests, and 85% backend line coverage. None is an achieved result until the corresponding generated evidence exists.

## Node backend modes and failure injection

Set `PROCESSING_MODE=sync` or `PROCESSING_MODE=async` in the root `.env`, then run `docker compose up -d --build backend`. Set the same value in the k6 environment so the report describes the mode actually running.

To force consumer failures, set `APP_PROFILE=benchmark` and `APP_FAILURE_INJECTION_EVERY_N=1`, then restart the backend. Every projection attempt will fail, including retries, and valid events should appear in the administrator dead-letter view. Restore `APP_FAILURE_INJECTION_EVERY_N=0`, restart, and replay the events. Verify notification/audit deduplication and DLT state in PostgreSQL. Failure injection is ignored outside the benchmark profile.

Rate limits and fraud rules remain enabled by default. A single demo customer will hit the 60-transfers-per-minute limit and rolling fraud limits during a load run. Record those settings and distinguish accepted transfers, fraud rejections, rate limits, and HTTP errors; raw request throughput is not successful payment throughput. Do not weaken these controls in a shared or production environment.
