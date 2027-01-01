# Integrate BrowserStack for remote browser execution

| Decision information | |
| --- | --- |
| Decision reference | ADR-007 |
| Status | Accepted |
| Recorded date | 21 December 2026 |
| Author | Andrew Dobbins |
| Record type | Retrospective |
| Summary | Extend browser environment coverage through remote sessions and local tunnelling. |

## Context

Local browser execution provides valuable coverage but is constrained by the browser and operating system environments available on the execution host.

## Decision

Integrate BrowserStack Automate using its Node.js SDK and BrowserStack Local, with dedicated configuration and independently triggered cloud execution. API and database operations within combined scenarios remain on the execution host.

## Alternatives

- Rely exclusively on locally installed browsers.
- Maintain dedicated browser infrastructure.
- Deploy the application publicly for remote browser access.

## Rationale

- Extend browser and operating system coverage.
- Enable remote browsers to access a locally provisioned application.
- Reuse existing test specifications and framework components.
- Retain access to session-level cloud diagnostics.
- Keep standard regression independent of cloud service availability.

## Consequences

### Benefits

- Broader execution environment coverage.
- Additional diagnostic capabilities.
- Reduced need to maintain dedicated browser infrastructure.

### Trade-offs

- External service availability, usage costs and account requirements.
- Additional network, tunnel and SDK dependencies.
- Platform-specific limitations and differences in diagnostic availability and result classification.

## Supporting references

- [BrowserStack cloud execution](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#browserstack-cloud-execution)
- [Known limitations](https://github.com/AndrewDobbinsQA/playwright-automation/blob/5b7b04b/README.md#known-limitations)

## Related architecture decisions

- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-014 — Controlled self-service execution](adr-014-controlled-self-service-execution.md)
