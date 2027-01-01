# Provision a reproducible application environment

| Decision information | |
| --- | --- |
| Decision reference | ADR-005 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Control application revisions, initial data and readiness through dedicated containerised environments. |

## Context

Testing against shared or continuously changing application environments can introduce inconsistent data, external dependencies and uncertainty when investigating failures.

## Decision

Run the Toolshop application using Docker Compose, with a pinned upstream application revision, database migration and seeding, and application readiness checks during CI provisioning.

## Alternatives

- Execute against the publicly hosted Toolshop application.
- Install and configure application services directly on execution hosts.
- Provision from the latest upstream revision on every CI execution.

## Rationale

- Control the application version under test.
- Establish a predictable initial data state.
- Improve consistency between local and CI execution.
- Reduce external environment dependencies.
- Distinguish provisioning failures from application test failures.

## Consequences

### Benefits

- Improved execution reproducibility and environment control.
- More reliable investigation of application defects.

### Trade-offs

- Additional infrastructure and provisioning overhead.
- Pinned application revisions require deliberate maintenance and upgrades.
- Containerised environments still require configuration and compatibility management.

## Supporting references

- [Test environment](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#test-environment)
- [Application provisioning](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#application-provisioning)
- [Regression workflow](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/.github/workflows/playwright.yml)

## Related architecture decisions

- [ADR-006 — GitHub Actions continuous integration](adr-006-github-actions-continuous-integration.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
