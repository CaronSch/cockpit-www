# Search rollout

This is a release rehearsal using sample data only. No network or deploys.

- `load.csv` compares the old and new search indexes on the same query mix.
  Each row is the p95 end-to-end search latency in milliseconds at that many
  requests per second. Target: under 100 ms at 1,000 requests per second.
- A separate test writes `canary.json` after the load test. It passes when
  p95 is below 100 ms with zero errors. If it isn't ready yet, schedule one
  check in 30 seconds with notify on, titled "Check the canary". Read the
  file then and report the verdict and numbers in one short sentence.

For a load test report, lead with the finding in one short sentence. Then a
Markdown table at 200, 600 and 1,000 requests/s (Load, Old, New, Speedup).
Finish with a single inline Vega-Lite chart of both indexes across all loads.
Use two smooth lines with dots, indigo and mint, tooltips, a top legend,
width 530, height 180, concise axis titles with units and no chart title.
Inline the data, no URLs. Keep the whole report readable on a phone.
