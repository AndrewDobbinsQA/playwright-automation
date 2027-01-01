# Standardise execution evidence across testing capabilities

| Decision information | |
| --- | --- |
| Decision reference | ADR-011 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Prospective |
| Summary | Establish a common, validated execution evidence model to support trustworthy dynamic capability reporting. |

## Context

The portfolio presents execution evidence across multiple testing capabilities. Playwright, BrowserStack and k6 produce different result formats, execution metadata and reporting artefacts. Manually maintained evidence can become outdated or inconsistent with actual execution outcomes.

Dynamic reporting requires a reliable mechanism for identifying, validating and publishing evidence without misrepresenting incomplete, unsuccessful or missing executions.

## Decision

Introduce a dedicated execution evidence architecture with a versioned common model representing executions, testing capabilities and individual results.

Use source-specific adapters to normalise execution outputs, an explicit inventory to establish expected coverage, and validation and aggregation mechanisms to determine evidence completeness and integrity.

Distinguish the latest execution attempt from the last valid evidence. Preserve execution provenance and distinguish missing, incomplete and unsuccessful outcomes.

Treat CI as the authoritative source for published CI evidence, with explicit publication of local execution evidence. Keep framework safeguard results separate from application testing capability evidence.

Decouple evidence collection and publication from its presentation within the portfolio.

## Alternatives

- Continue maintaining execution evidence manually.
- Consume source-specific reports directly within capability pages.
- Adopt a single external reporting platform.

## Rationale

- Establish consistent evidence semantics across independent testing capabilities.
- Prevent incomplete or invalid evidence from silently replacing trustworthy results.
- Preserve traceability between published evidence and its originating execution.
- Support additional execution sources without coupling them to presentation logic.

## Consequences

### Benefits

- Trustworthy and repeatable dynamic reporting.
- Explicit visibility of evidence completeness and execution outcomes.
- Reduced manual maintenance of capability pages.
- Extensible evidence collection and publication.

### Trade-offs

- Additional infrastructure, validation and regression testing.
- Ongoing maintenance of schemas, adapters and expected execution inventories.
- Publication must account for execution failures, unavailable artefacts and sensitive information.

## Supporting references

- [Dynamic execution evidence — Issue #84](https://github.com/AndrewDobbinsQA/playwright-automation/issues/84)

## Related architecture decisions

- [ADR-003 — Independent testing layers](adr-003-independent-testing-layers.md)
- [ADR-006 — GitHub Actions continuous integration](adr-006-github-actions-continuous-integration.md)
- [ADR-007 — BrowserStack remote browser execution](adr-007-browserstack-remote-browser-execution.md)
- [ADR-009 — Expected failure safeguards](adr-009-expected-failure-safeguards.md)
- [ADR-010 — Independent performance testing](adr-010-independent-performance-testing.md)
- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
- [ADR-013 — Historical execution trend analysis](adr-013-historical-execution-trend-analysis.md)
- [ADR-014 — Controlled self-service execution](adr-014-controlled-self-service-execution.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
