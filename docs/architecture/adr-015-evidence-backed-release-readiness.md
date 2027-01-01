# Assess release readiness from coordinated regression evidence

| Decision information | |
| --- | --- |
| Decision reference | ADR-015 |
| Status | Accepted |
| Recorded date | 30 December 2026 |
| Author | Andrew Dobbins |
| Record type | Prospective |
| Summary | Provide a transparent release discussion aid from independently verified full regression evidence without a weighted score or automated release approval. |

## Context

A successful workflow or high pass rate alone does not establish release suitability. Expected failures, flaky tests, performance thresholds and incomplete or incomparable evidence must remain distinct. A targeted execution cannot establish full regression coverage.

## Decision

Version the readiness policy independently of the evidence schema. Assess only the original, independently reconciled coordinated regression: all configured Playwright projects and capabilities (including database validation) and both k6 workloads, using the inventory and configured thresholds at the recorded framework revision. BrowserStack is additional, separately recorded coverage, not part of this assessment. Never substitute other executions.

Apply these rules in descending precedence:

- **Not ready:** any unexpected functional failure (including timeout) or breached performance threshold.
- **Insufficient evidence:** absent, incomplete, interrupted or unassessed required evidence, or a revision that cannot be identified as a clean framework and application pair.
- **Review required:** verified expected failures, flaky outcomes, unexpected passes or retries remain for consideration.
- **Ready:** all required evidence is complete and comparable, with no adverse findings.

Ready means the required regression criteria were met; it does not waive normal release review or approval. Review required highlights specific additional findings for consideration before a release decision. Retain every applicable reason, even when a higher-priority outcome applies. Capability labels describe their own observed results, not independent release approvals. Preserve verified defect links as recorded at execution time; do not infer current issue status. Use the configured workload thresholds, not invented latency targets.

Associate assessments with the original regression and its finish time. Evidence is applicable for seven days from completion only to the exact recorded clean framework/application revision pair. A different target revision invalidates applicability immediately. Dirty application setup is reported honestly; an identical commit identifier alone does not prove identical checkout contents. The portfolio does not designate a current release candidate; historical assessments are retained and freshness is shown separately. No latest-run fallback, automatic release approval or numerical readiness score.

For coordinated CI, provision the pinned Toolshop frontend from its committed lockfile without running the upstream version-stamping script, which rewrites a tracked source file. Keep this startup override outside the application checkout and scoped to full regression. Record the actual application revision and working tree status before and after execution; do not hide changes or normalise dirty application evidence. Local checkouts may remain dirty and are assessed accordingly.

Derive the additive projection from validated immutable history without changing original records, publication eligibility or outcome classification. Present a concise headline in the authenticated console for the exact published full regression, and detailed reasons and capability links within the full regression page.

## Alternatives

- Weighted quality score or simple pass rate.
- Combine the latest independently executed capabilities.
- Automatically approve releases.

## Rationale

Explicit decision rules make evidence limitations visible and give stakeholders a defensible basis for risk-based release discussions.

## Consequences

Known defects, incomplete coverage and revision uncertainty require human review. The assessment covers only the configured regression and environment, not security, accessibility, production performance or all release risks. Seven days is a portfolio policy, not an industry standard.

## Supporting references

- [Release readiness assessment — Issue #95](https://github.com/AndrewDobbinsQA/playwright-automation/issues/95)

## Related architecture decisions

- [ADR-009 — Expected failure safeguards](adr-009-expected-failure-safeguards.md)
- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
- [ADR-014 — Controlled self-service execution](adr-014-controlled-self-service-execution.md)
