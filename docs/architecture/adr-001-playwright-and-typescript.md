# Adopt Playwright and TypeScript

| Decision information | |
| --- | --- |
| Decision reference | ADR-001 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | A unified functional automation foundation with typed code, browser coverage and integrated diagnostics. |

## Context

The framework required a maintainable automation solution supporting cross-browser execution, reliable synchronisation, meaningful failure diagnostics and extensibility beyond browser-based testing.

## Decision

Adopt Playwright as the primary functional automation framework and TypeScript as the implementation language.

## Alternatives

Selenium represented an alternative based on previous commercial automation experience. No formal comparative evaluation was recorded in the available project evidence.

## Rationale

- Native auto-waiting and condition-based assertions reduce reliance on fixed delays.
- A unified test runner supports browser and API testing.
- Composable fixtures support reusable setup and isolated test data.
- TypeScript provides static type checking and improved maintainability.
- Integrated tracing and reporting support efficient failure investigation.

## Consequences

### Benefits

- Consistent foundation for local, CI and cloud execution.
- Extensibility into combined testing and supporting database validation.

### Trade-offs

- Requires familiarity with TypeScript and Playwright-specific concepts.
- Browser installations and framework dependencies require ongoing maintenance.
- Static type checking does not replace runtime data validation.

## Supporting references

- [Framework technology stack](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#technology-stack)
- [Playwright configuration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/playwright.config.ts)
- [Project dependencies](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/package.json)

## Related architecture decisions

- [ADR-002 — Modular automation architecture](adr-002-modular-automation-architecture.md)
- [ADR-004 — Composable fixtures and isolated test data](adr-004-composable-fixtures-and-isolated-test-data.md)
