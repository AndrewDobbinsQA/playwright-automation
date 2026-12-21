# Establish continuous integration through GitHub Actions

| Decision information | |
| --- | --- |
| Decision reference | ADR-006 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Automate functional regression and keep specialised cloud and performance workflows independent. |

## Context

Reliance on manually initiated local regression testing can lead to inconsistent validation and limited visibility of the impact of individual contributions.

## Decision

Use GitHub Actions to execute standard functional regression automatically on pushes to `main` and pull requests targeting `main`, with separate manually triggered cloud and performance workflows.

## Alternatives

- Manual local regression testing.
- An independently managed CI platform.
- A single workflow encompassing all execution capabilities.

## Rationale

- Integrate validation directly into the contribution workflow.
- Establish repeatable execution and consistent validation checks.
- Associate execution evidence with identifiable repository revisions.
- Preserve independent execution of specialised testing capabilities.

## Consequences

### Benefits

- Earlier visibility of regression failures.
- Improved traceability and repeatability.
- Reduced reliance on manual regression initiation.

### Trade-offs

- Workflow configuration requires maintenance.
- CI execution consumes resources and introduces provisioning overhead.
- Successful automated checks do not replace engineering judgement.

## Supporting references

- [Continuous integration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#continuous-integration)
- [Playwright workflow](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/.github/workflows/playwright.yml)
