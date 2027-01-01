# Coordinate full regression execution evidence

| Decision information | |
| --- | --- |
| Decision reference | ADR-012 |
| Status | Accepted |
| Recorded date | 27 December 2026 |
| Author | Andrew Dobbins |
| Record type | Prospective |
| Summary | Correlate independently executed full functional and performance suites within a deliberate, traceable regression. |

## Context

Individual capability pages report validated evidence from independently initiated executions. Their latest results may originate from different revisions, environments or dates. Combining those results would not establish that a full regression was performed.

## Decision

Reserve a unique regression identity, distinct component execution identities, an independently discovered inventory, repository provenance and a start timestamp before execution.

A full regression comprises the complete configured Playwright functional suite across its five capabilities, followed by the independent k6 performance suite. BrowserStack remains targeted cloud coverage outside the mandatory regression scope. Preserve the independent runner outcome semantics and exit statuses; do not execute performance workloads concurrently with functional tests.

Use a versioned terminal manifest to record orchestration status and finish time. Reconcile only the reserved full-scope components against their reference inventory, identities, provenance and execution window. Determine completeness separately from test outcomes and retain missing or interrupted evidence without substituting other runs.

Support explicitly initiated local and CI regressions. Apply independent CI authority verification or explicit local approval before publication, and preserve immutable history. Previously recorded uncorrelated evidence remains independent.

## Alternatives

- Combine the latest capability results regardless of their execution context.
- Embed performance and functional testing into a single runner.
- Continue presenting only independent capability histories.

## Rationale

Explicit correlation enables meaningful cross-capability assessment while preserving independent execution, expected-failure safeguards and the evidence integrity boundaries established by ADR-011. Recorded dirty working tree states remain visible and do not prove identical repository contents.

## Consequences

### Benefits

- Traceable regression summaries without duplicating individual test results.
- Honest visibility of failed, incomplete and missing components.
- Independent capability execution and history remain available.

### Trade-offs

- Additional orchestration, manifest validation, trusted publication and projection safeguards.
- A deliberate full regression requires sequential functional and performance execution.

## Supporting references

- [Full regression results — Issue #90](https://github.com/AndrewDobbinsQA/playwright-automation/issues/90)

## Related architecture decisions

- [ADR-003 — Independent testing layers](adr-003-independent-testing-layers.md)
- [ADR-006 — GitHub Actions continuous integration](adr-006-github-actions-continuous-integration.md)
- [ADR-009 — Expected failure safeguards](adr-009-expected-failure-safeguards.md)
- [ADR-010 — Independent performance testing](adr-010-independent-performance-testing.md)
- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-013 — Historical execution trend analysis](adr-013-historical-execution-trend-analysis.md)
- [ADR-014 — Controlled self-service execution](adr-014-controlled-self-service-execution.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
