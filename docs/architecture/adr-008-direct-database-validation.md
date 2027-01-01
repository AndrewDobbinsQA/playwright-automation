# Implement direct database validation

| Decision information | |
| --- | --- |
| Decision reference | ADR-008 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Independently verify persisted state and relational data using read-only database checks. |

## Context

Successful UI interactions and API responses do not necessarily establish that application data has been persisted correctly or that underlying relational data remains consistent.

## Decision

Introduce direct MariaDB validation through a reusable database client, parameterised queries, typed result models and a worker-scoped connection pool. Support standalone database testing and independent persistence verification within combined scenarios.

## Alternatives

- Validate persisted state exclusively through REST API responses.
- Establish individual database connections within test specifications.
- Manipulate application data directly through SQL to establish test prerequisites.

## Rationale

- Provide independent evidence of persisted application state.
- Validate relational data and integrity.
- Centralise connection configuration and resource management.
- Reuse database capabilities across relevant scenarios.
- Preserve application behaviour by using read-only database validation and supported APIs for test data provisioning.

## Consequences

### Benefits

- Increased confidence in data integrity and persistence.
- Improved cross-layer defect investigation.

### Trade-offs

- Dependency on the underlying database schema.
- Additional configuration, connection management and SQL knowledge.
- Direct database access requires appropriate security controls.

## Supporting references

- [Database testing architecture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#database-testing-architecture)
- [Database client](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/database/clients/DatabaseClient.ts)
- [Initial database validation issue](https://github.com/AndrewDobbinsQA/playwright-automation/issues/36)

## Related architecture decisions

- [ADR-003 — Independent testing layers](adr-003-independent-testing-layers.md)
- [ADR-004 — Composable fixtures and isolated test data](adr-004-composable-fixtures-and-isolated-test-data.md)
