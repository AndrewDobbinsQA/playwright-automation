# Analyse comparable historical execution evidence

| Decision information | |
| --- | --- |
| Decision reference | ADR-013 |
| Status | Accepted |
| Recorded date | 28 December 2026 |
| Author | Andrew Dobbins |
| Record type | Prospective |
| Summary | Project traceable execution trends from validated history without combining incompatible or missing observations. |

## Context

The portfolio retains immutable execution records and coordinated regression manifests. Recent results explain individual executions but do not show how outcomes and performance vary over time. Repeated executions against a pinned application revision may remain stable.

## Decision

Derive a versioned, read-only trend projection from independently validated execution evidence and its reference inventories. Reuse existing aggregation and publication boundaries; do not alter historical records, capture contracts or latest-attempt and last-complete semantics.

Establish comparison groups by capability, source, origin and normalised full or targeted scope. Within each group require matching selected functional test identities and projects, or matching performance workloads, configured threshold definitions and check inventories. Use independently reconciled expected selections rather than merely observed results. Changes to these comparability dimensions require separate series; unavailable comparison metadata cannot establish equivalence.

For coordinated regressions, compare only explicitly correlated manifests with matching expected component scopes and inventories. Preserve missing components and never substitute independent executions. Count each execution identity once in its applicable series.

Retain timestamps and execution or regression identities, framework and application revisions and working tree states for traceability. Revision changes are visible context rather than proof of causation; matching recorded configuration cannot establish identical application contents, environments or test implementations.

Present recorded functional outcomes distinctly, including verified expected failures, unexpected passes and flaky results. Present recorded latency, throughput, reliability and threshold assessments for equivalent workloads. Complete failed executions remain valid observations; incomplete, missing or unassessed values must be distinguished from zero or passing results. Do not interpolate across evidence gaps. A single complete observation is not a trend.

Provide a dedicated, accessible execution trends destination with capability and execution environment selection, chronological observations and links to underlying results. Local, CI and targeted cloud series remain independent; any local and CI comparison displays distinct series. Keep manually archived observations separate.

## Alternatives

- Compare the latest results or pool execution environments into an overall pass percentage.
- Maintain a separate mutable analytics database.
- Introduce advanced statistical analysis before establishing comparable evidence.

## Rationale

A derived projection makes retained evidence useful for quality engineering and future release readiness assessment without weakening trust or implying that observed trends establish release suitability.

## Consequences

### Benefits

- Traceable, honest comparisons of recorded outcomes and performance.
- No additional application executions or history migration required.

### Trade-offs

- Comparison boundaries may yield sparse or empty series.
- Recorded provenance cannot establish unrecorded configuration or environmental equivalence.

## Supporting references

- [Historical execution trend analysis — Issue #93](https://github.com/AndrewDobbinsQA/playwright-automation/issues/93)

## Related architecture decisions

- [ADR-009 — Expected failure safeguards](adr-009-expected-failure-safeguards.md)
- [ADR-010 — Independent performance testing](adr-010-independent-performance-testing.md)
- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
