# Establish independently executable testing layers

| Decision information | |
| --- | --- |
| Decision reference | ADR-003 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Select the simplest sufficient testing layer and combine layers where additional evidence is valuable. |

## Context

Exclusive reliance on browser-based end-to-end testing can introduce unnecessary execution overhead and make failures difficult to isolate. Different application risks require different forms of validation.

## Decision

Establish independently executable UI, REST API and database testing layers, supplemented by combined scenarios where cross-layer verification provides additional confidence.

## Alternatives

- Browser-based end-to-end testing as the primary validation approach.
- Completely separate automation frameworks for each testing layer.

## Rationale

- Select the simplest sufficient approach based on risk.
- Verify service behaviour without unnecessary browser interactions.
- Independently verify persisted application data.
- Reuse existing components in combined scenarios.
- Support targeted execution and failure isolation.

## Consequences

### Benefits

- Broader validation capabilities.
- More focused regression execution and diagnostics.
- Reduced dependence on browser-based tests for non-UI requirements.

### Trade-offs

- Requires knowledge of multiple application layers.
- Additional configuration and environment dependencies.
- Coverage must be coordinated to avoid unnecessary duplication.

## Supporting references

- [Playwright project configuration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/playwright.config.ts)
- [ENG-001 — Risk-based test design and testing-layer selection](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#3-risk-based-test-design-and-testing-layer-selection)

## Related architecture decisions

- [ADR-008 — Direct database validation](adr-008-direct-database-validation.md)
- [ADR-010 — Independent performance testing](adr-010-independent-performance-testing.md)
- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
