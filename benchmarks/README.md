# Repeatable benchmarks

Install k6 and start the complete Docker Compose stack. Run from the repository root:

```powershell
$env:SCENARIO='normal'; $env:VUS='50'; $env:DURATION='30s'; k6 run benchmarks/k6/transfers.js
```

Use `SCENARIO=duplicate`, `SCENARIO=insufficient`, or `SCENARIO=contention` for the other flows. For the insufficient-funds scenario, temporarily disable the maximum-amount fraud rule so the request reaches the balance check; `INSUFFICIENT_AMOUNT` defaults to `999999`. Set `VUS=500` only on a machine sized for that load. To compare processing modes, restart the backend once with `PROCESSING_MODE=sync` and once with `PROCESSING_MODE=async`, keeping all other variables identical. The generated JSON and Markdown files are ignored by Git because they are measurements from a specific machine.

Targets are 500 concurrent virtual users, 35% lower request latency in asynchronous mode, 99.9% eventually processed events during injected failure tests, and 85% backend line coverage. None is an achieved result until the corresponding generated evidence exists.
