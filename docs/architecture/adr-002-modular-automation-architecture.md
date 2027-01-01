# Adopt a modular automation architecture

| Decision information | |
| --- | --- |
| Decision reference | ADR-002 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Separate responsibilities to improve test readability, reuse and maintainability. |

## Context

Combining application interactions, test data and assertions within individual specifications increases duplication and maintenance complexity as coverage expands.

## Decision

Separate test specifications, page objects, API clients, fixtures, typed models and reusable assertion helpers according to their responsibilities.

## Alternatives

- Self-contained test specifications.
- A heavily abstracted framework with general-purpose utilities.

## Rationale

- Keep test specifications focused on behaviour and intent.
- Centralise reusable application interactions.
- Reduce duplication across scenarios.
- Introduce abstractions where genuine reuse requirements emerge.

## Consequences

### Benefits

- Improved readability, maintainability and extensibility.
- Reduced impact of application changes across multiple tests.

### Trade-offs

- Contributors must understand the framework's component structure.
- Inappropriate abstraction can introduce unnecessary indirection and complexity.

## Supporting references

- [Framework architecture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#framework-architecture)
- [ENG-001 — Reusability and abstraction](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#5-reusability-and-abstraction)

## Related architecture decisions

- [ADR-004 — Composable fixtures and isolated test data](adr-004-composable-fixtures-and-isolated-test-data.md)
- [ADR-008 — Direct database validation](adr-008-direct-database-validation.md)
