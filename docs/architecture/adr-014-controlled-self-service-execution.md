# Introduce controlled self-service test execution

| Decision information | |
| --- | --- |
| Decision reference | ADR-014 |
| Status | Accepted |
| Recorded date | 29 December 2026 |
| Author | Andrew Dobbins |
| Record type | Prospective |
| Summary | Provide an authenticated execution console that makes automation accessible without weakening execution or evidence publication controls. |

## Context

Non-technical stakeholders should understand execution scope, initiate permitted automation and interpret traceable results without terminal commands or CI configuration. The static public portfolio must remain read-only. The initial demonstration restricts execution access to the repository owner.

## Decision

Host a separate TypeScript execution service and same-origin console on Cloudflare Workers, protected by Cloudflare Access with GitHub authentication. Validate signed Access tokens (issuer, audience, expiry) and the owner's allowlisted identity server-side on every protected operation. Protect all production and preview routes or disable unused routes. Reject cross-origin mutations and require CSRF protection.

Use a dedicated GitHub App installed only on the portfolio repository, with Actions write and necessary read permissions. Store its private key and short-lived installation tokens server-side. Never expose credentials, sensitive diagnostics or generic GitHub API proxying. Permit only validated workflow and parameter combinations on `main`, with a clear pre-dispatch scope.

Reuse the full regression, full API performance and BrowserStack workflows. Introduce a controlled targeted functional dispatch path with allowlisted capabilities and projects, not arbitrary test filters. Preserve push and pull request CI behaviour and independently validate captured scope. Extend publication eligibility only for the exact trusted manual workflow and evidence contract.

Maintain minimal request and run state in a SQLite-backed Durable Object. Atomically reserve capacity before dispatch and bind idempotency keys to normalised requests. Initially permit one active self-service execution, five accepted reservations per UTC day (at most two BrowserStack reservations) and a sixty-second dispatch interval. Limits are server-configurable and do not govern direct GitHub Actions execution. Reconcile uncertain dispatches before retrying or freeing potentially occupied capacity.

Request and retain the authoritative workflow run ID, attempt and conclusion. Distinguish queued, running, completed, failed, cancelled and unavailable states from evidence publication. Link results only when independently admitted evidence for that run and attempt appears in the published projection. Workflow success alone does not establish passing outcomes or publication. Preserve trusted publication, immutable history, expected-failure safeguards and trend comparison rules.

## Alternatives

- Require operators to use GitHub Actions directly.
- Embed dispatch credentials in the browser or build bespoke authentication.
- Introduce unrestricted, general-purpose orchestration.

## Rationale

A constrained console makes automation approachable without weakening existing validation and publication safeguards. Managed authentication and a narrowly scoped backend separate public evidence from privileged operational control.

## Consequences

### Benefits

- Accessible, traceable execution and progress without technical commands.
- Bounded resource consumption and independently validated results.

### Trade-offs

- Additional hosting, authentication, secret rotation and operational responsibilities; service limits remain provider-dependent.
- Owner-only demonstration, not multi-user administration, arbitrary parameters, scheduling, raw log streaming or release readiness assessment.

## Supporting references

- [Controlled self-service test execution — Issue #94](https://github.com/AndrewDobbinsQA/playwright-automation/issues/94)
- [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [GitHub App installation authentication](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
- [GitHub Actions workflow dispatch API](https://docs.github.com/en/rest/actions/workflows?apiVersion=2026-03-10#create-a-workflow-dispatch-event)

## Related architecture decisions

- [ADR-006 — GitHub Actions continuous integration](adr-006-github-actions-continuous-integration.md)
- [ADR-009 — Expected failure safeguards](adr-009-expected-failure-safeguards.md)
- [ADR-011 — Standardised execution evidence](adr-011-standardised-execution-evidence.md)
- [ADR-012 — Coordinated full regression execution evidence](adr-012-coordinated-full-regression.md)
- [ADR-013 — Historical execution trend analysis](adr-013-historical-execution-trend-analysis.md)
- [ADR-015 — Evidence-backed release readiness](adr-015-evidence-backed-release-readiness.md)
