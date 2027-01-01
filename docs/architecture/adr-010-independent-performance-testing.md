# Separate performance testing from functional automation

| Decision information | |
| --- | --- |
| Decision reference | ADR-010 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Measure API performance through independent k6 workloads and baseline-informed thresholds. |

## Context

Functional automation verifies application behaviour but does not establish how services respond under sustained or concurrent workloads. Performance testing requires dedicated workload models, metrics and acceptance thresholds.

## Decision

Adopt Grafana k6 as an independent API performance testing capability, with dedicated configurations, HTTP clients, workload specifications and execution workflows. Separate preparation and warm-up activity from measured execution, with lightweight response correctness checks and baseline-informed performance thresholds.

## Alternatives

- Use Playwright to simulate concurrent API requests.
- Integrate performance workloads into standard functional regression.
- Rely on individual API response-time assertions.

## Rationale

- Use tooling specifically designed for performance measurement.
- Establish repeatable and representative workloads.
- Measure latency percentiles, throughput and reliability.
- Avoid influencing functional regression through concurrent performance workloads.
- Independently assess response correctness under load.

## Consequences

### Benefits

- More meaningful and measurable performance evidence.
- Independent execution and reporting.
- Clear separation between functional correctness and performance characteristics.

### Trade-offs

- Additional tooling, configuration and contributor knowledge.
- Limited reuse of Node.js-based Playwright components due to runtime differences.
- Performance baselines and thresholds require periodic reassessment.
- Results remain dependent on the execution environment and workload characteristics.

## Supporting references

- [API performance testing architecture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#api-performance-testing-architecture)
- [API performance testing](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#api-performance-testing)
- [API performance dashboard](https://andrewdobbinsqa.github.io/playwright-automation/capabilities/api-performance.html)

## Related architecture decisions

- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
- [ADR-013 — Historical execution trend analysis](adr-013-historical-execution-trend-analysis.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
