# Use composable fixtures and isolated test data

| Decision information | |
| --- | --- |
| Decision reference | ADR-004 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Provision dedicated temporary customer accounts and manage their lifecycle through reusable fixtures. |

## Context

Stateful tests that depend on shared customer accounts risk interfering with one another, producing inconsistent outcomes and leaving modified application data.

## Decision

Use composable Playwright fixtures to dynamically provision temporary customer accounts through the REST API, establish test prerequisites and manage automated cleanup.

## Alternatives

- Shared, pre-existing customer accounts.
- Customer creation and cleanup within individual test specifications.

## Rationale

- Establish an independent initial state for each relevant scenario.
- Reduce dependence on previous test outcomes.
- Centralise provisioning and cleanup responsibilities.
- Avoid unnecessary browser interactions during test preparation.
- Reuse fixtures across standalone API and combined testing layers.

## Consequences

### Benefits

- Improved test isolation and repeatability.
- Reduced duplication of setup and teardown logic.

### Trade-offs

- Additional dependencies on application API availability.
- Failed provisioning or cleanup can affect execution reliability and requires explicit reporting.

## Supporting references

- [Custom fixtures and test data management](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#custom-fixtures-and-test-data-management)
- [Authentication fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/fixtures/auth.fixture.ts)

## Related architecture decisions

- [ADR-002 — Modular automation architecture](adr-002-modular-automation-architecture.md)
- [ADR-008 — Direct database validation](adr-008-direct-database-validation.md)
