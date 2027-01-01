# Establish expected-failure safeguards

| Decision information | |
| --- | --- |
| Decision reference | ADR-009 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Keep known defects visible while protecting the integrity of regression outcomes. |

## Context

Known application defects should remain visible within regression coverage. However, native expected-failure annotations can accept failures unrelated to the intended defect, potentially concealing regressions.

## Decision

Implement a reusable expected-failure helper and custom reporter that validate defect-specific failure signatures, reject unexpected outcomes and enforce unsuccessful execution when safeguard violations occur. Independently validate safeguard behaviour through controlled framework regression tests.

## Alternatives

- Skip tests affected by known defects.
- Allow known defects to fail every regression execution.
- Rely solely on native Playwright expected-failure annotations.

## Rationale

- Retain executable regression coverage for documented defects.
- Prevent unrelated errors from being accepted as expected failures.
- Detect unexpected passes and resolved defects.
- Preserve traceability between accepted failures and GitHub issues.
- Independently verify the reliability of the safeguard itself.

## Consequences

### Benefits

- Greater confidence in regression outcomes.
- Continued visibility of known application defects.
- Stronger protection against misleading successful executions.

### Trade-offs

- Additional framework complexity and maintenance.
- Failure signatures require careful definition and validation.
- External execution platforms may classify expected failures differently.

## Supporting references

- [Expected-failure safeguard architecture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#expected-failure-safeguard-architecture)
- [Independent framework regression testing](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#independent-framework-regression-testing)
- [Expected-failure helper](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/helpers/expected-failure.ts)
- [Example tracked defect — profile house number](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24)

## Related architecture decisions

- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
