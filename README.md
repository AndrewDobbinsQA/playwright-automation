# Playwright Automation Framework

[![Playwright Tests](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/playwright.yml/badge.svg?branch=main)](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/playwright.yml)
[![BrowserStack Tests](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/browserstack.yml/badge.svg?branch=main)](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/browserstack.yml)
[![API Performance Tests](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/performance.yml/badge.svg?branch=main)](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/performance.yml)

![Playwright](https://raw.githubusercontent.com/AndrewDobbinsQA/AndrewDobbinsQA/main/assets/badges/playwright.svg)
![Grafana k6](https://img.shields.io/badge/Grafana%20k6-7D64FF?style=flat&logo=k6&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat&logo=nodedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=flat&logo=mariadb&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?style=flat&logo=githubactions&logoColor=white)
![BrowserStack](https://raw.githubusercontent.com/AndrewDobbinsQA/AndrewDobbinsQA/main/assets/badges/browserstack.svg)

[![View technical report – Test automation & quality engineering](docs/assets/technical-report-banner.png)](https://andrewdobbinsqa.github.io/playwright-automation/technical-report.html)

## Contents

- [Overview](#overview)
- [Project Highlights](#project-highlights)
- [Recommended Starting Points](#recommended-starting-points)
- [Framework at a Glance](#framework-at-a-glance)
- [Project Objectives](#project-objectives)
- [Application Under Test](#application-under-test)
- [Technology Stack](#technology-stack)
- [Framework Architecture](#framework-architecture)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Test Environment](#test-environment)
- [Running Tests](#running-tests)
- [API Performance Testing](#api-performance-testing)
- [Cross-Browser Testing](#cross-browser-testing)
- [BrowserStack Cloud Execution](#browserstack-cloud-execution)
- [Current Test Coverage](#current-test-coverage)
- [Continuous Integration](#continuous-integration)
- [Reporting and Failure Diagnostics](#reporting-and-failure-diagnostics)
- [Exploratory Testing and Defect Management](#exploratory-testing-and-defect-management)
- [Development Workflow](#development-workflow)
- [Development Roadmap](#development-roadmap)
- [Acknowledgements](#acknowledgements)
- [Licence](#licence)
- [Author](#author)

## Overview

An independently developed test automation framework using Playwright and TypeScript, targeting the Practice Software Testing Toolshop application through standalone browser-based UI testing, REST API testing, direct MariaDB database validation and combined scenarios spanning the UI, API and database layers.

The project builds upon commercial test automation experience and demonstrates a practical approach to designing, developing and maintaining reliable, scalable and maintainable automated test suites.

The framework is being developed incrementally, with an emphasis on test reliability, reusable components, test isolation, automated test data management, cross-browser coverage, reproducible test environments and continuous integration.

Selected UI and combined scenarios also support remote execution through BrowserStack Automate and Local, from both a developer workstation and a dedicated GitHub Actions workflow.

An independent API performance testing layer using Grafana k6 and TypeScript complements the functional automation framework. It provides repeatable workload execution, response correctness validation, baseline-informed performance thresholds and a dedicated GitHub Actions workflow with granular performance metrics, execution logs and environment metadata.

### Technical Engineering Report

The [Technical Engineering Report (PDF)](docs/technical-report.pdf) provides a visual overview of the framework architecture, engineering decisions, BrowserStack cloud integration, standalone database validation, combined UI/API/database testing and continuous integration strategy.

The report also documents the expected-failure safeguard architecture, independent framework regression coverage and controlled negative-path validation through standard Playwright and BrowserStack execution. It complements this README by explaining the engineering rationale, challenges encountered, solutions implemented and evidence of successful delivery.

The refreshed report also documents the independent Grafana k6 API performance layer, including workload design, reusable components, warm-up isolation, baseline investigation, threshold rationale, controlled CI threshold failure and recovery, and successful post-merge manual execution.

The [browser-based technical engineering report](https://andrewdobbinsqa.github.io/playwright-automation/technical-report.html) is hosted through GitHub Pages. The [PDF version](docs/technical-report.pdf) remains available for download, with the self-contained [HTML source](docs/technical-report.html) version-controlled alongside it to support future maintenance and reproducible report generation.

### Portfolio and Engineering Documentation

The [portfolio website](https://andrewdobbinsqa.github.io/playwright-automation/) brings together the framework capabilities, recorded local, CI and BrowserStack execution evidence, and API performance results alongside the technical engineering report.

The portfolio's first feature is [Self-service execution](https://playwright-automation-execution.andrewdobbinsqa.workers.dev/), a separate, owner-only execution console protected by Cloudflare Access and GitHub authentication. It allows the authorised operator to initiate approved automation, follow workflow status and navigate to independently verified results. Portfolio visitors can explore the read-only evidence without signing in or receiving execution privileges. See [Operating the protected execution console](#operating-the-protected-execution-console) for the operator guide and deployment checks.

The dedicated [Full regression results page](https://andrewdobbinsqa.github.io/playwright-automation/full-regression.html) consolidates explicitly correlated functional and API performance execution evidence, with separate local and CI histories and direct links to the original capability assessments.

The [Engineering documentation hub](https://andrewdobbinsqa.github.io/playwright-automation/documentation.html) provides versioned, practical guidance for contributors and reviewers.

- [ENG-001 — Automation coding standards and best practices](docs/standards/automation-coding-standards.md): Risk-based testing, maintainability, reliability and contributor validation, with interactive testing-layer selection and test-data lifecycle.
- [ENG-002 — Pull request review guidelines](docs/standards/pull-request-review-guidelines.md): Risk-based review, constructive feedback, contributor development and merge readiness, with interactive review lifecycle and validation guidance.
- [ENG-003 — Contributor onboarding guide](docs/standards/contributor-onboarding-guide.md): Practical setup, initial test execution, failure investigation and progressive contributor development.
- [ENG-004 — Responsible AI-assisted development guidelines](docs/standards/responsible-ai-development-guidelines.md): Human accountability, responsible AI use, secure information handling, verified evidence and contributor development.

The [Architecture decision library](https://andrewdobbinsqa.github.io/playwright-automation/architecture/) records significant technical decisions, their rationale, alternatives and consequences. See the [ADR guidance and template](docs/architecture/README.md) for creating and maintaining records.

Engineering standards are maintained in Markdown under `docs/standards/`. The Markdown is the authoritative source; the corresponding HTML pages and documentation hub are generated using a shared template. Document references, versions and summaries are taken from the source metadata. Reusable SVG diagrams reside in `docs/assets/diagrams/`; annotated sections are progressively enhanced on the website while the Markdown and static diagrams remain useful independently. Architecture decision records are maintained in Markdown under `docs/architecture/`; the library index and individual HTML pages are generated from these sources.

To update the documentation website, install Python 3 and Pandoc (for example, `brew install pandoc` on macOS). From the repository root, after editing the Markdown, run:

```bash
python3 scripts/build_documentation.py
python3 scripts/build_documentation.py --check
```

Commit the Markdown and generated HTML together. Use the same Pandoc version for generation and consistency checks, as output can vary between versions. The static HTML is published through GitHub Pages without requiring a runtime Markdown renderer.

To preview the portfolio locally:

```bash
python3 -m http.server 8765 --directory docs
```

Open [http://127.0.0.1:8765/](http://127.0.0.1:8765/) in a browser from the machine running the server.

## Project Highlights

### Test Coverage & Execution

| Metric | Coverage |
| --- | ---: |
| Distinct automated functional test scenarios | 103 |
| Standalone UI scenarios | 10 |
| REST API scenarios | 84 |
| Combined scenarios | 4 |
| Combined scenarios incorporating database validation | 3 |
| Database validation scenarios | 5 |
| Configured standard regression executions | 131 |
| Standard Playwright projects | 8 |
| Independent framework regression scenarios | 2,022 (10 expected-failure safeguards, 152 evidence schema tests, 154 inventory safeguards, 315 semantic and integration safeguards, 301 capture, adapter and cloud selection safeguards, 37 aggregation safeguards, 34 inventory association safeguards, 56 controlled ingestion safeguards, 201 dashboard projection and presentation safeguards, 51 publication admission safeguards, 31 persistent history safeguards, 52 trusted publication integration safeguards, 40 response-time interval safeguards, 46 granular response-time capture safeguards, 58 coordinated regression contract safeguards, 30 coordinated regression capture and orchestration safeguards, 23 coordinated CI capture safeguards, 39 coordinated regression publication safeguards, 34 coordinated publication integration safeguards, 19 responsive site navigation safeguards, 20 historical evidence retirement safeguards, 4 capability coverage presentation safeguards, 11 portfolio interaction feedback safeguards, 15 historical trend comparison safeguards, 15 historical outcome projection safeguards, 13 historical performance projection safeguards, 17 historical dashboard integration safeguards, 44 historical trend presentation safeguards, 51 self-service execution contract safeguards, 15 targeted functional workflow safeguards, 30 self-service server security safeguards, 32 durable execution and publication correlation safeguards 40 protected console and operator interaction safeguards and 32 subsequent live-publication, historical status, console feedback, portfolio entry-point and shared console navigation safeguards) |
| Expected executions across all execution sources | 142 (131 Playwright, 9 BrowserStack and 2 k6) |
| Independent API performance scenarios | 2 |
| Supported browser engines | 3 |
| Validated cloud browsers | 3 |

The independent k6 performance testing layer provides two API workload scenarios, covering catalogue browsing and product details. These workloads are excluded from the functional regression and framework regression totals. The portfolio capability pages describe the scope of their test coverage separately from recorded results; the API performance and standalone database pages summarise their actual checks in plain language, with detailed assertions and limits documented below. Shared interaction styles provide neutral pressed states and hover feedback for actionable controls only, suppress the native blue tap highlight without disabling native navigation, and retain visible keyboard focus. Desktop hover rules are limited to a hover-capable primary fine pointer; static result cards do not imply interactivity.

The latest safeguard-enabled standard CI regression completed with **123 conventional passes, 8 documented expected failures and zero unexpected failures** across 131 test executions, with no safeguard violations. All ten expected-failure framework safeguards available at the time of that CI execution also passed.

All five standalone database validation scenarios have been successfully executed both locally and within the standard CI workflow. Three existing combined scenarios now incorporate direct database validation, with their expected outcomes verified locally across Chromium and WebKit. The enhanced combined suite has also achieved its expected outcomes in standard CI across all three browser engines, and the database-enabled profile persistence scenario has passed on remote Chrome in CI.

Selected BrowserStack scenarios have been validated across Chrome, Edge and Firefox on Windows 11, with successful cloud execution from both a local workstation and GitHub Actions. These executions are additional to the standard regression totals.

The latest reviewed performance CI validation, manually dispatched from the default branch on 17 December 2026, completed **1,200 measured HTTP requests and 6,600 response correctness checks** across two sustained workloads, with zero HTTP failures and all ten performance thresholds satisfied. Controlled threshold failure and subsequent recovery have also been verified in CI.

### Key Engineering Capabilities

- **Framework architecture:** Reusable page objects, typed REST API clients, response models, assertion helpers and a dedicated database access layer.
- **Combined UI/API/database automation:** Cross-layer validation of product details, customer profile persistence and data integrity through browser interactions, independent REST API requests and direct SQL queries.
- **Database validation:** Standalone catalogue integrity checks and combined application state verification using read-only MariaDB queries, typed query results, parameterised SQL and worker-scoped connection pooling.
- **API performance testing:** Independent k6 and TypeScript workloads, reusable HTTP clients, runtime response checks, warm-up isolation, baseline-informed latency thresholds, minimum request volumes and granular performance metrics.
- **Test isolation:** Composable API, authentication and database fixtures supporting automated customer provisioning, authentication and resource cleanup.
- **Test reliability:** Condition-based synchronisation, runtime response validation and trace-driven failure investigation.
- **Reproducible environments:** Docker-based application provisioning using a pinned Toolshop revision.
- **Continuous integration:** Automated functional regression, independent framework validation, on-demand API performance testing and controlled cloud browser execution through dedicated GitHub Actions workflows.
- **Cloud execution:** On-demand remote browser testing through BrowserStack Automate and Local, reusing existing test specifications.
- **Quality engineering:** Exploratory testing, structured defect reporting, documented expected failures, assertion-signature safeguards and independent framework regression validation.
- **Development practices:** Issue-driven development, defined acceptance criteria and structured pull request validation.

## Recommended Starting Points

The following resources provide a guided introduction to the framework's architecture, engineering decisions and technical implementation.

| Implementation | Demonstrates |
| --- | --- |
| [Portfolio website](https://andrewdobbinsqa.github.io/playwright-automation/) | Framework capability pages and recorded execution evidence |
| [Technical Engineering Report (PDF)](docs/technical-report.pdf) | Visual architecture, engineering decisions, technical investigations, performance testing and validated delivery outcomes |
| [Engineering documentation](https://andrewdobbinsqa.github.io/playwright-automation/documentation.html) | Versioned engineering guidance for contributors and reviewers |
| [Combined customer profile tests](tests/combined/customer/profile.spec.ts) | API-driven prerequisites, UI interactions and independent API and database verification |
| [Combined product details tests](tests/combined/products/details.spec.ts) | Relational SQL queries, computed API attributes and browser consistency |
| [Combined fixture](fixtures/combined.fixture.ts) | Composition of authentication and database fixtures using Playwright `mergeTests` |
| [Authentication fixtures](fixtures/auth.fixture.ts) | Fixture composition, isolated test data and automated cleanup |
| [Page objects](pages/) | Encapsulation of reusable browser interactions |
| [REST API clients](api/clients/) | Reusable HTTP request abstraction and explicit token handling |
| [Database client](database/clients/DatabaseClient.ts) | Reusable database access, typed query results and parameterised query support |
| [Database fixture](fixtures/database.fixture.ts) | Worker-scoped connection pooling and automated resource cleanup |
| [Database catalogue integrity tests](tests/database/products/catalogue-integrity.spec.ts) | Direct SQL-based data integrity validation |
| [Catalogue browsing performance test](performance/tests/api/catalogue-browsing.ts) | Sustained API workload, warm-up isolation and baseline-informed performance thresholds |
| [Product details performance test](performance/tests/api/product-details.ts) | Dynamic test data discovery, deterministic product selection and response correctness under load |
| [Performance API client](performance/clients/ProductsClient.ts) | Reusable k6 HTTP requests and normalised endpoint metric tags |
| [Performance response checks](performance/helpers/response-checks.ts) | Reusable runtime response validation during workload execution |
| [Typed models](api/types/) | TypeScript request and response structures |
| [Runtime assertions](api/assertions/) | Reusable response and behavioural validation |
| [Expected-failure helper](helpers/expected-failure.ts) | Conditional defect annotations and assertion error signatures |
| [Safeguard reporter](reporters/expected-failure.reporter.ts) | Detection of unrelated errors and enforcement of unsuccessful run outcomes |
| [Framework regression tests](tests/framework/expected-failure.spec.ts) | Independent process-level validation of safeguard behaviour |
| [Expected execution inventory](evidence/inventory/generate-inventory.ts) | Controlled discovery, canonical identities, capability classification and cross-source coverage expectations |
| [Inventory integration safeguards](tests/framework/evidence/inventory-integration.spec.ts) | Validation against actual repository discovery and execution scopes |
| [Account lockout tests](tests/api/auth/account-lockout.spec.ts) | Stateful authentication and account state verification |
| [Standard CI workflow](.github/workflows/playwright.yml) | Automated environment provisioning and regression execution |
| [BrowserStack workflow](.github/workflows/browserstack.yml) | Controlled remote browser execution and resource management |
| [Performance CI workflow](.github/workflows/performance.yml) | Independent API infrastructure, performance quality gates, evidence retention and environment teardown |
| [Defect #24](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24) | Data integrity defect discovery and regression traceability |
| [Pull request #29](https://github.com/AndrewDobbinsQA/playwright-automation/pull/29) | Structured delivery of BrowserStack integration |

## Framework at a Glance

```mermaid
flowchart TD
    UI[UI specifications] --> PO[Page objects]
    Combined[Combined specifications] --> PO
    Combined --> Clients[REST API clients]
    API[API specifications] --> Clients
    Combined --> Fixtures[Composable fixtures]
    API --> Fixtures
    Fixtures --> Clients
    Clients -.-> Models[Typed request and response models]
    API --> Assertions[Reusable assertion helpers]
    Combined --> Assertions
    PO --> Browser[Standard or remote browser]
    Browser --> Frontend[Toolshop frontend]
    Browser --> Backend[Laravel REST API]
    Clients --> Backend
    Backend --> DB[(MariaDB)]
    Combined --> Merged[Combined fixture]
    Merged --> Fixtures
    Merged --> DBFixture
    Combined -.-> DBTypes
    DBTests[Database specifications] --> DBFixture[Worker-scoped database fixture]
    DBFixture --> DBClient[Database client and pool]
    DBClient -.-> DBConfig[Database configuration]
    DBTests -.-> DBTypes[Typed query results]
    DBClient --> DB
    Performance[k6 API performance specifications] --> PerfClient[Performance HTTP client]
    Performance --> PerfChecks[Runtime response checks]
    Performance -.-> PerfConfig[Performance configuration]
    PerfClient --> Backend
```

The diagram illustrates component responsibilities and principal dependencies rather than a literal call graph. Fixtures manage test prerequisites and cleanup; API clients issue runner-side requests independently of the browser. Standalone database and selected combined specifications query MariaDB directly through a runner-side connection pool, independently of the browser and REST API. See [BrowserStack Cloud Execution](#browserstack-cloud-execution) for the remote connectivity architecture.

The independent k6 layer generates protocol-level HTTP workloads directly against the REST API using its own client, configuration and response checks. It does not depend on Playwright fixtures, browser execution or direct database access.

## Project Objectives

- Develop a maintainable and extensible test automation framework.
- Implement meaningful standalone UI, REST API, combined UI/API/database and standalone database test coverage.
- Validate application data integrity through direct, read-only database queries.
- Establish repeatable API performance workloads and evidence-informed quality gates for latency, request volume and response correctness.
- Validate application functionality across multiple browser engines.
- Support independent test execution through isolated test data and automated resource management.
- Establish a reproducible Docker-based test environment.
- Integrate automated testing into a continuous integration pipeline.
- Support controlled cloud browser execution against privately provisioned application environments.
- Provide meaningful test reporting and failure diagnostics.
- Follow structured software development and version control practices.

## Application Under Test

The framework targets [Practice Software Testing – Toolshop](https://github.com/testsmith-io/practice-software-testing), an open-source e-commerce application designed for practising software testing.

The application provides functionality including:

- User authentication
- Product browsing
- Product search and filtering
- Shopping cart management
- Checkout
- REST API endpoints

The test environment uses a pinned revision of the Sprint 5 application to provide a consistent application baseline and reduce the risk of unexpected upstream changes.

## Technology Stack

| Technology | Purpose |
| --- | --- |
| Playwright Test | Test automation, fixture management and execution |
| Grafana k6 | Protocol-level API performance testing, metrics collection and threshold enforcement |
| TypeScript | Strongly typed test and framework development |
| @types/k6 | TypeScript definitions for the independent k6 runtime |
| Node.js | JavaScript runtime |
| npm | Dependency management |
| tsx | TypeScript execution for the Node.js performance evidence orchestrator |
| Ajv and ajv-formats | Strict JSON Schema Draft 2020-12 validation and format checking |
| dotenv | Environment variable configuration |
| Docker | Containerised application environment |
| Docker Compose | Application service orchestration |
| MariaDB | Relational database and direct application data integrity validation |
| MariaDB Connector/Node.js (`mariadb`) | Database connectivity, connection pooling and parameterised SQL execution |
| GitHub Actions | Continuous integration, manually initiated cloud execution and API performance testing |
| BrowserStack Automate | Remote browser execution and session diagnostics |
| BrowserStack Local | Connectivity between remote browsers and privately hosted test environments |
| BrowserStack Node SDK | Playwright integration and remote session orchestration |
| Git | Version control |

## Framework Architecture

The framework uses the Page Object Model design pattern to separate page interactions from test scenarios.

Page objects encapsulate application locators and reusable interactions, allowing test specifications to focus on test intent, expected behaviour and assertions.

Reusable assertion helpers encapsulate common validation logic, reducing duplication across test specifications whilst keeping assertions separate from page interactions.

Parameterised test scenarios separate test data from execution logic, allowing multiple inputs and expected outcomes to be validated using a consistent test implementation.

Custom Playwright fixtures encapsulate reusable API clients, environment-specific credentials, temporary customer provisioning, authentication setup and test data cleanup.

### REST API Testing Architecture

The API layer uses Playwright's native `APIRequestContext` through a shared, test-scoped API fixture consumed by the browser-independent `api` project and combined browser projects. API requests use a separate base URL and a centrally configured `Accept: application/json` header, independently of the frontend base URL.

#### API Clients

| Client | Responsibility |
| --- | --- |
| `ProductsApi` | Catalogue, detail, related product and search requests, including reusable pagination retrieval |
| `AuthApi` | Login, token refresh and logout requests |
| `UsersApi` | User profile retrieval, temporary customer registration, administrator user retrieval and customer deletion |

API clients receive Playwright's `APIRequestContext` through constructor dependency injection.

Authentication tokens are supplied explicitly to individual requests rather than being maintained as mutable client state. This supports independent authentication scenarios, including missing, malformed, tampered and invalidated token requests.

#### Response Models and Assertions

- TypeScript interfaces model endpoint-specific responses, shared product properties, generic pagination, authentication tokens, user profiles and nullable fields.
- Reusable assertions validate HTTP status codes, JSON content types, pagination metadata, product structures, authentication token responses and user profile structures at runtime.
- TypeScript interfaces alone do not validate runtime responses.
- Customer and administrator profile assertions validate role-dependent attributes and the absence of sensitive response data.
- JWT structure assertions and a reusable signature tampering utility support positive and negative authentication scenarios.

#### Product Catalogue Validation

- Product, category and brand identifiers are resolved dynamically from seeded data rather than hardcoded.
- Cross-endpoint comparisons validate product relationships, result completeness and uniqueness.
- Search validation includes both standard and rental catalogues.
- Focused spec files and parameterised scenarios keep functional coverage maintainable.

#### Authentication Validation

- Positive and negative login scenarios validate authentication responses and error handling.
- Stateful account lockout scenarios validate failed login attempt counters, account locking and successful login reset behaviour.
- Customer and administrator profile scenarios validate role-dependent response attributes and cross-endpoint data consistency.
- Token refresh scenarios validate token rotation, original token invalidation and rejection of invalid authentication tokens.
- Logout scenarios validate successful token invalidation and subsequent rejection of profile, refresh and repeated logout requests.
- Tampered token scenarios verify that unsuccessful requests do not invalidate the original legitimate authentication token.

### API Performance Testing Architecture

The performance layer uses Grafana k6 independently of Playwright. A dedicated HTTP client wraps `k6/http` requests; configuration and response-check helpers are shared across workload specifications. The runtime uses explicit TypeScript module extensions and a separate strict TypeScript configuration, avoiding dependencies on the Node.js-based Playwright clients and fixtures.

Each workload distinguishes preparation from measurement through phase tags. The setup function verifies availability and prepares the data required for the test. During the workload, virtual users issue requests, validate response correctness and record metrics. The product details scenario discovers its identifiers dynamically from the first catalogue page rather than depending on hardcoded seeded IDs.

[Shared scenario definitions](performance/config/scenario-definitions.ts) provide workload settings, threshold expressions and response check names for both native k6 execution and expected inventory generation. [Scenario options](performance/config/scenario-options.ts) translate these definitions into native k6 configuration, reducing configuration drift without introducing a Playwright runtime dependency.

See [API Performance Testing](#api-performance-testing) for the workload design, threshold rationale, execution commands and validation evidence.

### Combined UI, API and Database Testing Architecture

Combined scenarios reuse existing page objects, API clients, typed response models, runtime assertions and composable fixtures. Three of the four scenarios additionally consume the database fixture through `fixtures/combined.fixture.ts`, which uses Playwright's `mergeTests` to compose the authentication and database fixture layers without changing their respective scopes.

- API-driven customer provisioning establishes isolated browser test prerequisites.
- Product details are compared against relational SQL results, including brand, category, image metadata, specifications and computed API attributes, before browser validation.
- Independent API requests and direct database queries verify persisted phone and city changes following UI interactions.
- Customer integrity checks compare original and updated records to verify preservation of unmodified attributes, including house number (known defect #24).
- API-derived baseline values establish profile form readiness before editing.
- Temporary customer accounts are removed through API fixture teardown; database pools are closed during worker teardown.

The API-provisioned customer login scenario remains UI/API-only. Standalone UI, REST API, combined and database suites remain independently executable.

### Database Testing Architecture

The browser-independent `database` project validates persisted catalogue data directly in MariaDB without relying on frontend or API responses.

| Component | Responsibility |
| --- | --- |
| `database/config/database.config.ts` | Resolves connection settings from environment variables and validates required credentials and port |
| `database/clients/DatabaseClient.ts` | Encapsulates a MariaDB connection pool, generic query execution and pool shutdown |
| `database/types/product.types.ts` | Models catalogue, product detail and specification query results |
| `database/types/customer.types.ts` | Models selected non-sensitive customer profile columns |
| `fixtures/combined.fixture.ts` | Composes authentication and database fixtures |
| `fixtures/database.fixture.ts` | Provides a worker-scoped database client and closes its pool during teardown |
| `tests/database/products/catalogue-integrity.spec.ts` | Executes independent catalogue integrity checks |

The database fixture is initialised only when consumed. Each worker has its own pool with a connection limit of two; teardown attempts to close the pool even when a test fails. Configuration is resolved when the client is created, so unrelated projects do not require database credentials.

The client supports parameterised queries to keep values separate from SQL statements. Generic result types provide compile-time assistance rather than runtime schema validation. MariaDB count and stock results are represented as `bigint`, decimal prices as strings and boolean flags as numbers. Combined tests explicitly normalise these values when comparing them with API responses; nullable values are handled explicitly.

The initial suite uses read-only `SELECT` queries against seeded catalogue data and does not depend on fixed product identifiers or a hardcoded catalogue count. The client itself does not enforce read-only SQL or least-privilege access. Combined scenarios also use read-only, parameterised `SELECT` queries with explicit column selection and dynamically resolved identifiers. Direct database writes remain outside the current scope; customer creation and cleanup continue through the API.

### Custom Fixtures and Test Data Management

Shared API fixtures are defined in `fixtures/api.fixture.ts`. Authentication fixtures in `fixtures/auth.fixture.ts` extend this base fixture layer. Both standalone API and combined tests consume the appropriate fixture layer. The API request context is disposed of during teardown.

Fixtures are resolved through Playwright's dependency injection mechanism and are initialised only when required by a test or another fixture.

| Fixture | Responsibility |
| --- | --- |
| `apiRequest` | Creates and disposes of an independent API request context |
| `productsApi` | Provides an instance of the product API client |
| `authApi` | Provides an instance of the authentication API client |
| `usersApi` | Provides an instance of the user management API client |
| `customerCredentials` | Supplies seeded customer credentials from environment variables |
| `adminCredentials` | Supplies seeded administrator credentials from environment variables |
| `temporaryCustomer` | Provisions an isolated customer account and manages its cleanup |
| `authenticatedCustomer` | Extends temporary customer provisioning with validated authentication setup |
| `databaseClient` | Provides a worker-scoped MariaDB connection pool and manages its shutdown |

#### Temporary Customer Lifecycle

Stateful authentication and combined customer tests use dynamically generated customer accounts rather than modifying the seeded customer account.

The temporary customer fixture follows this lifecycle:

1. Generate unique customer credentials using UUID-based test data.
2. Verify administrator authentication before provisioning test data.
3. Register a temporary customer through the application API.
4. Validate the registration response and obtain the customer identifier.
5. Provide the customer identifier, credentials and registration profile to the test.
6. Execute the test scenario.
7. Obtain a fresh administrator authentication token during fixture teardown.
8. Delete the temporary customer and assert successful HTTP 204 cleanup.

The fixture uses a `try/finally` structure to attempt cleanup following test execution, including when test assertions fail.

Cleanup failures are explicitly reported. Cleanup cannot be guaranteed if the application becomes unavailable, execution is interrupted or registration does not provide a usable customer identifier.

#### Fixture Composition

The shared `apiRequest` fixture supplies the API clients. The authentication fixture layer extends the shared API fixture layer rather than recreating the clients.

The combined fixture composes the authentication and database fixture layers using `mergeTests`, preserving lazy initialisation and worker-scoped database pooling. Standalone fixtures remain independently available.

The `authenticatedCustomer` fixture depends on `temporaryCustomer` and `authApi`.

It authenticates the provisioned customer, validates the initial token response and exposes the authentication token alongside the existing customer data.

```text
authApi + usersApi + adminCredentials
                 |
                 v
         temporaryCustomer
                 |
                 v
       authenticatedCustomer
                 |
                 v
           Test execution
                 |
                 v
      Temporary customer cleanup
```

Profile, token refresh and logout tests consume the authenticated customer fixture where authentication is a test prerequisite rather than the behaviour under test.

Login and account lockout scenarios retain explicit control over authentication requests and use the underlying temporary customer fixture directly where required.

This approach centralises repeated authentication setup whilst preserving test independence, explicit behavioural assertions and control over stateful authentication scenarios.

#### Test Isolation

- Temporary customer accounts use unique credentials to avoid shared account state conflicts.
- Stateful login and account lockout scenarios do not modify the seeded customer account.
- Token refresh and logout scenarios operate on independently provisioned customer accounts.
- Authentication tokens are managed explicitly within individual tests.
- Test-scoped fixtures support parallel execution without requiring shared mutable customer state.
- Seeded administrator credentials are used for administrative validation and test data cleanup.

### Execution Evidence Architecture

[ADR-011 — Standardise execution evidence across testing capabilities](docs/architecture/adr-011-standardised-execution-evidence.md) establishes a common, versioned evidence model for Playwright, BrowserStack and k6. The model separates execution metadata and provenance, capability-level completeness and individual test or performance results.

The current foundation comprises:

- [TypeScript evidence types](evidence/types/) with source-specific execution and result relationships.
- [Version 1 JSON schema](evidence/schemas/execution-evidence.v1.schema.json) and a [strict runtime validator](evidence/validation/schema-validator.ts) using Ajv. Invalid input is rejected rather than coerced, supplemented with defaults or stripped of unexpected properties.
- [Independent evidence contract safeguards](tests/framework/evidence/) comprising 152 runtime schema regression tests and nine compile-time assertions, separate from application testing evidence.

Structural validation establishes whether evidence conforms to the contract; it does not establish whether the expected coverage was executed or whether the reported outcomes are semantically consistent.

#### Coordinated Full Regression Evidence

[ADR-012 — Coordinate full regression execution evidence](docs/architecture/adr-012-coordinated-full-regression.md) defines a deliberate full regression as the independently executed full Playwright functional suite followed by the full k6 performance suite. Targeted BrowserStack executions remain separate. The [versioned regression plan and manifest](evidence/regression/types.ts) reserve distinct component identities, expected inventory, provenance and execution timestamps. The [regression validator](evidence/regression/validate-regression.ts) accepts only independently validated full-scope evidence explicitly associated with those reservations and rejects mismatched inventories, identities, revisions, CI attempts and execution windows. Coverage remains independent of outcomes and orchestration status; missing components are not replaced by unrelated results. Existing uncorrelated version 1 execution documents remain valid. This contract establishes consistency, not authenticity or publication authority.

The [coordinated publication foundation](evidence/publication/regression-publication-history.ts) defines one immutable admission receipt per explicitly reserved regression in a separate history directory, with both original component documents (or explicit missing components) and the independently regenerated reference inventory retained in the manifest. It applies the same local approval and clean-framework policy as independent executions and binds CI admission to the coordinated workflow, trusted main revision, exact run attempt and verified artifact digest. Correlated components cannot be admitted individually. Combined history validation reserves all three identities, detects cross-archive conflicts, validates historical receipts against their original reference and preserves idempotent replay. Its aggregation input preserves original component identities without inventing results for missing components. The trusted CI reconciliation and explicit local approval command now enter through the same combined admission boundary. The Pages workflow retains coordinated receipts alongside existing independent history and projects both without rewriting prior records.

The [coordinated runner](scripts/evidence/run-full-regression.ts) creates an exclusive reservation before starting either native runner. Each component independently validates its discovered inventory, scope and provenance against the reservation and records the reserved execution identity and shared regression ID. The runner waits for Playwright to finish before starting k6, even after ordinary test failures, and stops further launches on cancellation or an external process signal. It reconciles only the two reserved evidence/inventory pairs and writes a terminal manifest without replacing previous history. Native exit codes, execution status, evidence completeness and measured outcomes remain separate. Missing evidence is not inferred from previous runs; invalid or conflicting artifact pairs prevent manifest finalisation.

#### Expected Execution Inventory

The [inventory implementation](evidence/inventory/) establishes the expected coverage independently of execution outcomes. It uses a common internal TypeScript model across Playwright, BrowserStack and k6.

- **Canonical identity:** Functional tests use a versioned SHA-256 identifier derived from the repository-relative specification path and complete test title hierarchy. The logical identity is shared across browser projects; the project distinguishes individual executions. Renaming or moving a test changes its identity.
- **Capability classification:** Standard projects identify standalone UI, API and database coverage. Combined tests explicitly declare `@combined-ui-api` or `@combined-ui-api-database` to distinguish their testing layers.
- **Controlled discovery:** The [inventory generator](evidence/inventory/generate-inventory.ts) invokes Playwright with fixed configurations, `--list` and dedicated discovery reporters, without executing application tests. It captures the framework commit SHA and working tree state and checks that these remain consistent during discovery.
- **BrowserStack coverage:** Supported browser and scenario combinations are expanded from the standard inventory and cross-checked against local discovery using the BrowserStack configuration. This verifies scenario discoverability, not remote session execution or SDK-injected project availability.
- **Performance coverage:** The two k6 scenarios derive their expected workloads, thresholds and check names from the same definitions used during execution.
- **Scope selection:** [Scope selection](evidence/inventory/scope-selection.ts) supports full and targeted Playwright coverage, individual BrowserStack browser/scenario combinations, and full or targeted k6 coverage. Invalid, duplicate or unmatched selections are rejected.

The current locally validated inventory comprises:

| Testing capability | Playwright | BrowserStack | k6 | Total |
| --- | ---: | ---: | ---: | ---: |
| Standalone UI | 30 | 3 | 0 | 33 |
| Standalone API | 84 | 0 | 0 | 84 |
| Standalone database | 5 | 0 | 0 | 5 |
| Combined UI/API | 3 | 0 | 0 | 3 |
| Combined UI/API/database | 9 | 6 | 0 | 15 |
| API performance | 0 | 0 | 2 | 2 |
| **Total** | **131** | **9** | **2** | **142** |

These figures describe configured expectations, not completed executions or passing results. The inventory excludes framework regression tests and retries. BrowserStack entries represent supported combinations across separate targeted runs, rather than a single remote regression run.

The inventory is generated in memory and snapshotted for an individual capture; its associated snapshot is persisted at capture finalisation. It is not a published evidence artefact. A dirty working tree is identified as such, but the commit SHA and dirty state do not uniquely identify uncommitted content. The revision check does not detect every possible edit within an already dirty working tree.

The inventory is protected by 154 independent regression scenarios, including actual repository discovery, canonical identity checks, capability classification, source-specific inventory builders, scope selection and deterministic generation. These run as part of `npm run test:framework` without launching application tests or remote sessions.

#### Semantic Execution Evidence Validation

The [common evidence validation entry point](evidence/validation/evidence-validator.ts) validates unknown input against the versioned JSON schema before invoking the [semantic validator](evidence/validation/semantic-validator.ts). Structural validation protects the data contract; semantic validation checks whether the evidence is internally consistent with an independently generated expected execution inventory.

The semantic validation phases establish:

- **Execution and provenance:** Chronological consistency and compatible execution status, a known framework commit SHA matching the expected inventory, and matching recorded working tree states. An unavailable framework revision cannot establish an inventory association. Matching dirty states do not establish identical uncommitted contents.
- **Inventory reconciliation:** Source and scope-specific execution identities, capability attribution, specification metadata and unique result records. Targeted results cannot be represented as complete full-regression evidence.
- **Functional outcome assessment:** Consecutive retry indices, expected-failure verification applicability and outcome derivation. Unrelated or unverified expected failures and unexpected passes are not concealed by successful subsequent retries. The semantic validator does not independently verify raw application errors; verification remains a responsibility of the expected-failure safeguards and execution adapters.
- **Performance outcome assessment:** Expected workload configuration, response-time and request-count consistency, response check identities and observation counts, and independently evaluated threshold values and outcomes. The current scenarios require one observation per expected check per workload request for a definitive assessment. Unsupported threshold expressions are rejected rather than evaluated as arbitrary code.
- **Completeness:** Coverage is calculated from the selected inventory and independently assessed results, not trusted from declared completeness. Definitive failed assessments count as complete evidence; skipped and interrupted functional outcomes are partial, and unobserved performance scenarios remain missing. Partial performance observations may be retained without a definitive outcome.

Validation stops at the first failing phase and returns structured diagnostics. Only successful structural and semantic validation returns the evidence and derived execution and capability coverage. The result does not establish the authenticity of the original execution report, release readiness or eligibility for publication. A correctly reported failed or incomplete execution can still be valid evidence.

The validation layer is protected by 315 additional independent regression scenarios, including the common structural-to-semantic validation entry point. These are separate from application execution evidence and run without launching application tests or remote sessions.

The optional `metrics.responseTimeSeries` field extends the version-one performance evidence contract without rewriting previously admitted records. It belongs to the enclosing recorded workload and identifies the workload-tagged `http_req_duration` metric, milliseconds and the first observed workload response as its relative time origin. Intervals are contiguous half-open five-second windows, beginning at zero and ending with the last populated interval. Each contains a sample count and measured average, minimum and maximum durations; an interval containing no samples has explicitly null statistics. The representation is capped at 720 intervals and further bounded by the independently selected workload duration and graceful-stop period, including the full interval containing the configured end boundary. Semantic validation reconciles the sample counts, sample-weighted mean and extrema against the workload summary and rejects inconsistent observations. These measurements supplement rather than replace native threshold assessments. Missing interval evidence is not inferred from aggregate metrics. The same validated record and projection preserve the series, where supplied, without changing historical admission records. Raw sample tags, request details and arbitrary extra fields are not part of the interval contract. Forty independent interval evidence safeguards protect structural and semantic validation, compatibility and persistent publication.

#### Execution Evidence Capture and Source Adapters

The [capture layer](evidence/capture/) establishes a unique execution identifier, explicit scope, timestamps and repository provenance. It reconciles observations against the independently discovered inventory, derives completeness and validates the serialised evidence before writing a new JSON artefact atomically without overwriting an existing execution.

The [source adapters](evidence/adapters/) translate native execution observations into the common evidence contract:

- **Playwright:** An opt-in configuration and [execution evidence reporter](reporters/execution-evidence.reporter.ts) reconcile the discovered tests with the declared scope and capture individual attempts, durations, outcomes and expected-failure verification. The existing expected-failure reporter and evidence adapter share the same safeguard assessment.
- **BrowserStack:** The same reporter captures selected remote browser/scenario combinations using the SDK-injected project and canonical functional test identity. Remote execution is recorded as a separate evidence source, even when initiated locally.
- **k6:** An independent [TypeScript orchestrator](scripts/evidence/run-performance.ts) executes the selected workloads, processes native summaries against the shared scenario definitions and records workload-only metrics, response checks and threshold assessments. A [bounded granular metrics adapter](evidence/adapters/k6-response-time-series.ts) also derives response-time intervals from native JSON points, excluding warm-up and non-duration metrics and requiring the selected scenario and workload phase. It locates the earliest workload response irrespective of output order, preserves nanosecond timestamp precision when assigning five-second intervals and reconciles sample count, weighted mean and extrema against the independently normalised workload summary. Parsing is bounded to a 64 MiB input file, 256 KiB per NDJSON record and 100,000 workload response samples; only relative interval boundaries and aggregate statistics enter the normalised evidence. Temporary summaries and locally captured raw samples are removed during normal finalisation. The orchestrator uses a controlled k6 configuration rather than allowing ambient k6 options to silently override the intended workloads.

Validated evidence JSON and associated reference inventory snapshots are written under the ignored `evidence-results/` directory. The common contract does not include raw assertion errors, stack traces, request bodies, product identifiers or BrowserStack credentials. Native diagnostics and reports remain separate. Failed or incomplete executions may produce valid evidence; completeness is not a pass rate. A capture that cannot be validated produces no evidence artefact, and an abrupt termination or failure before capture starts may likewise leave no artefact.

Local integration validation on 22 December 2026 confirmed:

| Execution source | Observed evidence |
| --- | --- |
| Playwright | Targeted Chromium homepage pass and targeted API expected failure verified against issue #19, each with complete coverage of its selected scope |
| BrowserStack | Targeted Chrome on Windows homepage pass, with complete coverage of its selected scope |
| k6 | Both configured workloads completed with 590 workload requests each, zero failed requests and all ten thresholds passed |

These are local integration checks of the capture pipeline, not a new full functional or cloud regression baseline. The recorded local framework and application revisions identify their checkouts and working tree states, not proof that every running application component was built from those revisions.

There are 298 additional independent capture and adapter regression scenarios, including 23 performance diagnostics safeguards. See [Capture Standardised Execution Evidence](#capture-standardised-execution-evidence) for the opt-in commands.

#### Persistent Execution Inventory Association

The [inventory association](evidence/capture/inventory-association.ts) preserves the complete independently generated reference inventory used to validate an execution, including entries outside its selected scope. The evidence schema and existing evidence JSON path are unchanged. Each new successful capture writes two associated files:

```text
evidence-results/
├── <execution-id>.json
└── inventories/
    └── <execution-id>.json
```

The versioned inventory companion contains the execution ID, the SHA-256 digest of the exact evidence file bytes, the SHA-256 digest of the inventory snapshot's standard JSON serialisation and the inventory itself. Both files are written individually using exclusive atomic writes; the inventory is written first and the evidence last. Neither existing file is replaced. A capture interrupted between writes may leave an orphan inventory; the pair is not a cross-file transaction. Previously generated evidence without a companion remains unassociated and is not automatically retrofitted.

An association integrity check rejects missing or malformed documents, mismatched execution IDs, unsupported association versions and digest mismatches. A compatible pair returns both documents as unknown input: matching digests do not authenticate the source or establish the structural validity or trustworthiness of an external inventory. Controlled ingestion performs the runtime inventory checks and routes selected evidence through the existing structural and semantic validation before aggregation. Capturing a snapshot also does not prove identical uncommitted working-tree contents or publication eligibility.

There are 34 additional independent inventory association safeguards, including all three capture sources, missing and mismatched associations, non-overwriting persistence and interrupted or blocked persistence states. A genuine targeted Chromium homepage execution on 23 December 2026 also produced both associated artefacts and passed association integrity verification.

#### Execution Evidence Aggregation

The [aggregation foundation](evidence/aggregation/) consumes execution documents paired with their independently supplied reference inventories. Each document is revalidated using the common structural and semantic validator before any summaries are returned. Invalid evidence or duplicate execution identifiers reject the batch rather than silently discarding records.

- **Functional summaries:** Count all eight final outcome classifications separately, alongside recorded results, attempts, retries and independently derived coverage. Selected projects and deduplicated logical test titles, specification paths and canonical identities derive from the validated inventory, even if execution observations are missing. Each logical test retains the outcome of every selected project execution, including explicitly unrecorded results and verified defect references for expected failures. Results are matched by source, project and test identity rather than inferred from aggregate counts or an assumed browser matrix. A verified expected failure or an unexpected failure can both be complete evidence; neither is counted as an ordinary pass.
- **Performance summaries:** Preserve individual scenario results, workload configuration, metrics and threshold assessments. An absent scenario is represented explicitly and is distinct from a recorded but unassessed result. Response-time percentiles are not averaged across workloads or executions.
- **Execution history:** Retain each execution's source, scope, provenance, timestamps, execution status and coverage. The capability index references individual executions in deterministic newest-first order; targeted runs do not replace full regression records, and local and remote evidence remain identifiable.
- **Validation boundary:** The supplied reference inventory must match the recorded framework provenance. Matching dirty working-tree states does not establish identical contents. This in-memory foundation does not discover historical artefacts or decide which records are eligible for publication or comparison.

The aggregation logic is covered by 37 additional independent framework regression scenarios. Current result selection is a separate dashboard projection; aggregation itself does not select a baseline or calculate historical trends.

#### Controlled Evidence Ingestion and Local Aggregate Generation

The [controlled ingestion layer](evidence/ingestion/) accepts an explicit selection of execution IDs rather than automatically consuming every file in the results directory. It reads the corresponding evidence and inventory companions through bounded regular-file reads, rejects symlinked destinations, verifies their association and validates the persisted inventory at runtime. It checks known repository revisions, exact inventory object shapes, canonical functional test identities, capability attribution, duplicate executions, BrowserStack logical test mappings and supported performance workload and threshold definitions. These checks establish structural and internal consistency, not independent proof that the inventory represents all tests at the recorded revision.

Two distinct ingestion modes are supported:

- **Local preview:** An explicit selection of associated records is validated and aggregated using the captured inventory snapshot. The result is an unpublished preview, not independently authenticated evidence or a release assessment.
- **Reference-checked:** The caller must supply an independent reference inventory for each selected execution. The stored inventory must match that reference in full, including entries outside the selected scope. Reference matching does not authenticate the evidence or authorise publication.

Any invalid selected record rejects the batch. The existing aggregation entry point revalidates each execution against the resulting reference inventory. A collection is limited to 100 explicitly selected executions, 16 MiB per input artefact and 64 MiB of combined input bytes. The file-reading boundary assumes a controlled repository directory; it is not an isolation mechanism for a concurrently modified hostile filesystem.

The [local aggregate generator](scripts/evidence/aggregate-local.ts) writes a versioned preview JSON file under the ignored `evidence-results/aggregates/` directory without replacing earlier previews. It does not publish the data or update capability pages. The 56 additional independent ingestion safeguards cover runtime inventory validation, association and reference checks, file boundaries, multi-source aggregation and rejection of invalid batches.

#### Capability Dashboard Projection and Local Preview

The [dashboard projection](evidence/dashboard/build-dashboard.ts) consumes validated aggregation results and prepares a versioned, capability-specific execution history. It separates execution sources, local and CI origins, and exact execution scopes (including full regressions, project or test selections, cloud browser scenarios and performance workloads). Equivalent selection order does not create a new history.

Each history identifies the latest recorded attempt and the last complete execution independently. A definitive failure with complete evidence is eligible as the last complete execution; a newer incomplete attempt remains visible without replacing that result. Coverage always refers to the selected inventory, not the entire configured suite. The overall execution must be completed and complete before the capability result is selected as a complete baseline.

All six capability pages consume the shared dashboard projection as their sole source of current execution results. A native link on each page leads to its original, manually recorded December 2026 observations in the [historical execution evidence archive](docs/historical-execution-evidence.html). The archive preserves original result cards, dates, execution links and performance interval charts/tables without inventing standardised provenance or including those observations in the dynamic projection. Its native contents links appear in a sticky sidebar on wide desktop screens and a stacked contents panel on smaller screens, retaining full-width alternating capability backgrounds. Archived latency percentile comparisons use coral dashed markers at the original recorded thresholds, and their response-time series share the 2.5-second reveal duration while preserving recorded measurements and throughput presentation. Missing or invalid dynamic evidence is reported explicitly and does not fall back to static results. The execution overview provides fixed Local and Continuous integration cards, plus a Cloud browser execution card on Standalone UI and Combined UI/API/database only. The overview cards are navigation controls that consistently show evidence availability and the latest recorded execution timestamp across scopes, without displaying pass fractions or conflating evidence availability with successful outcomes. The selected detail view identifies the last complete full regression (or full performance run) separately from targeted executions; it never promotes a targeted pass to a full regression result. Local and CI retain both scope controls even when evidence is unavailable, while cloud execution presents only targeted evidence without unnecessary scope controls. Each source opens a dedicated detail view; full and targeted evidence remain separate, and cloud execution origins remain traceable. Targeted scopes appear in a compact list with only one detail panel expanded at a time. A single scope opens automatically; multiple scopes remain collapsed until selected, consistently across local, CI and cloud execution. Lists of ten or more scopes support search by test title, specification path, project, browser, scenario or origin, and initially display up to ten matching groups with a Show more control. The dynamic detail view shows outcome counts, coverage, timestamps, repository provenance and execution history. Expandable test lists display ten tests per page, with title/file search and applicable outcome filters spanning the entire list. History is paginated at five executions per page and uses compact, independently expandable rows showing the recorded date, pass/fail counts and verified expected failure counts where applicable, with machine-readable UTC timestamps retained and the timezone available by hovering over a historical date. Incomplete or other outcomes remain visible where applicable. Compact targeted execution summaries also show verified expected failure counts where present. Expanded history rows do not repeat the verified expected failure count already displayed in their compact summary. Each expanded row retains completion and coverage details, independently expandable Execution details (provenance), and compact workload-specific historical measurements, recorded threshold requirements and assessments, including latency, request failure rate, response check pass rate, workload volume and measured throughput. No historical requirements are inferred from current configuration; missing measurements remain explicitly unrecorded and raw threshold expressions remain accessible. History counts and multiple-test counts are presented as muted right-aligned text rather than parenthesised counts; single-test details omit redundant counts. Dynamic and historical cards share a 2.5-second, viewport-triggered animation of their visible passed count and result bar, with the actual recorded outcome retained for assistive technologies. The final state is displayed without animation when reduced motion is preferred or viewport observation is unavailable. A single explicitly selected functional test displays its readable title, multiple explicitly selected tests use an expandable title list, and full or project-wide selections display capability-specific coverage summaries. The Test details disclosure inside execution provenance presents readable test titles, individual outcome summaries, canonical identities as Test ID and specification paths as Test file. When multiple tests are selected, compact unnumbered rows show the outcome beside each title with an independent disclosure for project-specific results, safely linked and deduplicated verified defect references, and test identity. A single logical test displays its details directly within Test details. Project-specific outcome rows are shown for multi-project selections, including tests associated with only one of those projects; single-project selections omit the redundant project and outcome row while retaining verified defect links and test identity. Mixed browser results remain associated with the same logical test, and verified expected failures remain distinct from unexpected failures. Multi-test lists with individual outcomes offer an accessible outcome filter; lists of ten or more logical tests also support case-insensitive search by title or specification path, independent of viewport size. Combined filtering retains all project results for matching logical tests and reports the number of matching logical tests, rather than individual executions. Missing observations are labelled Not recorded. Current and historical executions have independent controls; older identity-only projections explicitly report that individual outcomes are unavailable. Published history is reprojected from the existing validated records without recapture or a change to the evidence contract. Test and targeted execution searches share a single charcoal focus border and accessible charcoal clear control that resets filtering and returns focus to the search field. Repository revisions display a twelve-character abbreviation and working tree state; the full commit SHA can be revealed and copied. Icon-only copy actions alongside the abbreviated revision or canonical identity preserve full identifiers, show a temporary checkmark after a successful copy and offer manual selection if clipboard access is unavailable. The layout wraps identifiers on narrow screens and retains larger touch targets. Expanded repository details do not reposition the copy controls, including in execution history. Performance workloads retain individual metrics and threshold assessments. The selected performance execution presents separate responsive workload panels with measured median, p95 and p99 latency bars on a shared zero-based scale, dashed markers derived from the recorded threshold expressions, throughput and workload request volume, response check totals and expandable plain-language threshold assessments showing requirements, recorded values and outcomes; exact k6 expressions, workload metric tags and raw values remain available in a further disclosure. Request volume is compared with its configured minimum rather than an assumed requests-per-second target. Visualisations update with the selected run; missing measurements are not plotted and unrecognised threshold expressions remain as text. Metric bars animate over 2.5 seconds when visible, respecting reduced-motion preferences. Each workload now also presents a responsive response-time graph from its validated five-second mean observations, using shared zero-based axes within the selected execution, a solid line for local execution and a dashed line for CI. Independent workload-wide average and peak measurements remain distinct from the interval means. The recorded series reveal progressively over 2.5 seconds when visible, including individually expanded historical graphs, with static final measurements when reduced motion is preferred or viewport observation is unavailable. The unclipped plot is observed independently of its drawing; pending series remain visible until the reveal actually begins. Empty windows break the line and are explicitly unmeasured in the expandable accessible interval table; older summary-only evidence retains its aggregate metrics without a fabricated time series. Expanded historical executions retain their compact threshold tables, with each workload’s own recorded graph and interval data available through an independent Response times disclosure. Changing origin or scope never substitutes observations from another execution. Cross-execution trends remain a future enhancement. Capability-neutral warm stone freshness indicators with charcoal text compare newer recorded attempt timestamps against what the same browser last displayed for the same source, origin and scope; a first visit does not claim new evidence, and older snapshots do not reset the remembered timestamp. Execution overview indicators identify whether full suite, targeted or both types of evidence are new, while individual results retain their freshness indicators. Cloud execution uses a concise new evidence label because only targeted scopes are supported. Scope navigation and its default selection remain unchanged. This is a snapshot dashboard, not a real-time execution monitor.

The [local dashboard preview generator](scripts/evidence/preview-dashboard.ts) revalidates explicitly selected evidence/inventory pairs through controlled ingestion, writes a private copy of the documentation site under ignored `evidence-results/dashboard-previews/`, and places only the dashboard projection in that copy. The original `docs/` tree is not modified. Local-preview data is rendered only on loopback hosts. See [Preview Dynamic Capability Pages](#preview-dynamic-capability-pages).

The projection and presentation are covered by 192 independent framework regression scenarios, including projection tests and browser-independent presentation checks using a DOM double. The browser view is a presentation of the validated projection, not an independent evidence validator. Histories preserve different repository revisions and workload observations without claiming that those observations are directly comparable. Comparative trend charts are not yet derived by the current aggregate. Earlier manually recorded five-second performance time series are retained in the separate archive; newly captured validated interval observations are rendered dynamically from the selected execution.

[ADR-013 — Analyse comparable historical execution evidence](docs/architecture/adr-013-historical-execution-trend-analysis.md) defines trend comparability. The [versioned trend comparison index](evidence/trends/build-trend-index.ts) validates independently supplied inventories and execution documents, grouping each capability by recorded scope and selected test identities or workload configuration, thresholds and checks. Matching recorded configurations can identify distinct local and CI series without pooling measurements or assuming identical environments or revisions. Incomplete observations remain explicit gaps; only complete, completed executions contribute to complete-run trends, including complete failures. The index retains execution and regression references, timestamps and provenance.

The [functional outcome projection](evidence/trends/build-functional-trends.ts) retains native outcome counts for comparable capability executions and uses null chart values for incomplete observations rather than zeroes. The [coordinated regression trend projection](evidence/trends/build-regression-trends.ts) groups explicitly reconciled manifests by their complete reserved functional and performance selections, including absent component reservations. It retains separate functional execution and performance workload counts, distinguishes recorded outcomes from complete-run chart values, and never substitutes unrelated results. The [performance trend projection](evidence/trends/build-performance-trends.ts) retains independently reserved workload configurations, exact recorded latency and request statistics, response-check counts and threshold assessments for catalogue browsing and product details separately. Request failure and check pass ratios derive from their observed counts; unavailable values remain null rather than zero. Incomplete executions preserve recorded measurements but contribute no complete-run chart values. Within-run response-time interval samples remain with the associated execution, not the across-run history. The [versioned execution trend projection](evidence/trends/build-execution-trends.ts) combines the three projections as an additive, versioned field in the existing dashboard JSON. Both the trusted publication and private-preview paths use the same validated aggregation for current results and trends, without altering earlier dashboard semantics or evidence records. Older snapshots without trends remain compatible. The [Execution trends page](docs/execution-trends.html) provides capability, environment and comparison-scope selection, with separate workload selection for API performance. Chronological outcome and performance charts require at least two comparable complete observations, preserve gaps and use monochrome, distinct outcome patterns and latency line styles. Numeric summaries count up, stacked bars rise from their baseline and performance lines reveal chronologically using the established 2.5-second viewport-triggered animations. Axes and gap markers remain stationary, with final values visible to assistive technologies and static presentation when reduced motion is preferred or observation is unavailable. Recorded observations remain available below the charts (or without a chart when there is insufficient complete evidence), paginated at five per page with concise outcome or plotted metric summaries. Charts display the latest ten comparable observations (including evidence gaps) by default, in chronological order from left to right. Older and Newer controls browse the full retained history without changing the outcome legend or axis scales; all charts for the selected comparison share the same window. The recorded observations table remains independently paginated, with the newest observation first. Each observation links to the exact associated execution or coordinated regression, where detailed measurements and revision provenance remain available; current capability pages and full regression results provide contextual entry points. Local, CI and BrowserStack records remain independent, and manually recorded historical evidence is not included.

Standard Playwright CI is configured to capture the full suite using the existing evidence reporter and the actual independently checked-out Toolshop revision. The nested application checkout is excluded from framework Git status, while its own revision and working tree state remain independently recorded. After the regression step, controlled ingestion revalidates the associated evidence and inventory using the persisted snapshot. Valid failing or incomplete evidence may be retained without overriding the regression's native failure status. Only the validated pair is uploaded in a separate run- and attempt-scoped GitHub Actions artifact with 30-day retention; the HTML report remains separate. BrowserStack CI is configured to capture its explicitly selected remote project and scenario, using the same post-execution validation and run-scoped artifact retention. k6 CI is configured to capture both workloads as one full-scope execution, retaining separate granular metric and console diagnostics alongside the independently validated evidence and inventory pair. Representative genuine CI collection has been verified through successful [Playwright](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/51555317047), [BrowserStack](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/51555466931) and [k6](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/51555549616) feature-branch executions. These runs are suitable for private previews but not public dashboard evidence. Comparable historical trends are projected from validated records and presented separately from current execution results. No preview command publishes data.

#### Controlled Targeted Functional Execution

[ADR-014 — Introduce controlled self-service test execution](docs/architecture/adr-014-controlled-self-service-execution.md) establishes a fixed execution catalogue. The [targeted functional workflow](.github/workflows/targeted-functional.yml) accepts one of 14 functional selections through manual dispatch on `main`, using the same pinned Toolshop environment, expected-failure safeguards and execution evidence reporter as the existing suite. It does not alter the push or pull request workflow. Only the required browser engines are installed; API and database selections require no browser installation.

The [targeted execution runner](scripts/evidence/run-targeted-functional.ts) independently discovers the inventory at the recorded framework revision, resolves the selected capability and projects, and checks exact list-only discovery before executing tests. Combined capabilities use distinct whole capability tags and explicitly selected canonical test identities. An independently reference-checked capture must match the planned scope and workflow provenance before the dedicated run- and attempt-scoped artifact is uploaded. The publication job recognises this exact workflow and artifact identity, revalidates the allowlisted scope using the independent reference inventory, and retains the existing history and trend contracts. A failed workflow can still produce valid evidence; publication eligibility does not imply a pass.

For local scope inspection without executing application tests, use `npx --no-install tsx scripts/evidence/run-targeted-functional.ts --plan standalone-ui-chromium`.

#### Self-Service Server Security

The [Access authenticator](evidence/self-service/access-authentication.ts) validates the signed Cloudflare Access application assertion for each protected operation using Web Crypto RS256 verification and the configured team's rotating public keys. It checks the configured application audience, token type, validity period and exact allowlisted verified owner email, with an optional additional subject binding. Cookies and identity headers alone are not accepted. The [request guard](evidence/self-service/request-security.ts) restricts requests to the configured HTTPS console origin; mutations require same-origin JSON POST requests with the non-simple `X-Self-Service-Request: 1` header and a bounded body. Missing configuration, unauthorised identity and unverifiable signing keys deny access.

The [GitHub App client](evidence/self-service/github-app-client.ts) signs a short-lived app JWT using an unencrypted PKCS#8 key supplied by a server secret, then requests an installation token for this repository with Actions write and Contents read permissions. It verifies the returned repository and permissions, retains the token only in server memory until near expiry, and independently revalidates each execution request before dispatch. GitHub's pinned REST API version `2026-03-10` returns the authoritative workflow run identifier; the adapter never guesses a run from a list or retries an uncertain dispatch. Run inspection validates the repository, workflow path, event, branch and run identity, and retains the attempt, revision, status and conclusion without inferring publication or test success. Errors are reduced to bounded, non-sensitive results.

The 30 server security safeguards use generated RSA signing keys and mocked HTTP responses; neither live provider credentials nor network access are required. Production credentials and the Access owner identity must remain in private deployment configuration, never in the public portfolio or repository.

#### Durable Execution Coordination

The [reservation service](evidence/self-service/reservations.ts) and [SQLite-backed reservation store](evidence/self-service/sqlite-reservations.ts) atomically accept a normalised request, bind the caller's idempotency key to its owner subject and immutable selection, and confirm durable storage before dispatch. A partial unique SQLite index independently enforces one active reservation. The initial server-configurable limits are five accepted reservations per UTC day (including definitive dispatch failures), at most two BrowserStack reservations and at least 60 seconds between settled dispatches and subsequent reservations. Denied requests consume no capacity; replays return the original reservation. Direct GitHub Actions execution remains outside these limits.

The four permitted manual workflows accept an optional opaque server-generated reference used only in the workflow run name, leaving direct dispatch defaults and test selection unchanged. The service can recover a lost dispatch response by positively matching that reference, the dedicated App bot, repository, workflow path, event, branch and creation window in a complete bounded GitHub response. An empty search, ambiguous matches, provider unavailability or a process interruption cannot establish that a run was never created, so uncertain reservations remain active; no timeout or automatic retry clears them. Persistent idempotency identities prevent duplicate submission after process restart. Status lookups are rate-limited and stale observations cannot overwrite newer state. The original attempt (1) is inspected explicitly, and later direct Actions reruns do not replace a recorded self-service conclusion.

The [published evidence reader](evidence/self-service/published-evidence.ts) reads only the canonical public GitHub Pages dashboard, without credentials, and matches the exact run, attempt, framework revision, workflow provenance and requested capability or regression scope. It links only a unique recorded observation, including valid partial or failing evidence; a completed GitHub workflow does not imply a passing test outcome or successful publication. Responses are bounded and no local preview or arbitrary dashboard URL is accepted. The [execution coordinator](evidence/self-service/execution-coordinator.ts) provides internal binding-only operations for the protected Worker using a single SQLite-backed Durable Object instance. The execution service is deployed separately on Cloudflare Workers; no unauthenticated dispatch endpoint is exposed by the public portfolio.

The [private execution console](self-service/assets/index.html) uses the same typography, palette, responsive navigation, footer and interaction conventions as the portfolio. Its navigation links to the public Pages origin; the shared navigation script is served through the same protected static asset allowlist. Its [Worker entrypoint](evidence/self-service/worker.ts) authorises every asset and API request before invoking a single named coordinator; only a fixed catalogue, list, detail and validated submission are exposed. The [Workers configuration](self-service/wrangler.jsonc) requires the Worker to run before static asset delivery, disables alternate preview URLs and provisions SQLite-backed durable storage. Configuration and credentials are supplied separately during deployment. No private assets are copied into the public Pages build. The visible console automatically observes status every 15 seconds and refreshes on tab visibility restoration and when returning through browser history. Indeterminate activity feedback is limited to a confirmed submission or a verified active execution; newly observed terminal conclusions end the activity and receive a brief transition without implying test success or evidence publication. Once verified evidence becomes available, the console presents concise outcome counts and the exact results link. Concurrent publication checks share an in-flight snapshot retrieval and bounded per-execution evidence caching; browser session history records only a marker of previously verified publication, not trusted outcomes or links. Automatic polling updates the allowance restriction without requiring a page reload. The recent execution table provides explicit read-only status actions that focus the selected execution in the status panel while the active run continues to be observed. The selected row has a static status marker, not a redundant action. Confirmation is inline, and the console uses the shared portfolio conventions for internal evidence and external workflow links. Reduced-motion preferences are respected, and the UTC allowance boundary is displayed in the operator’s local time.

For a safe local review, run:

```bash
npx --no-install tsx scripts/evidence/preview-self-service.ts
```

Open `http://127.0.0.1:8768/`. This separate loopback-only preview uses the approved catalogue, ephemeral SQLite reservations and simulated workflow observations. The simulation advances through queued, running and completed on eligible provider observations, even if a browser poll is delayed. A brief simulated submission delay also makes immediate feedback visible. It has no provider credentials or outbound dispatch, and never publishes or links fabricated evidence. Restart it to clear demonstration state. The production Worker has no preview bypass. Local simulation is not a substitute for the live authentication, execution and publication checks described below.

The 32 additional durable execution and publication correlation safeguards exercise real SQLite constraints and transactions through Node.js 24, a simulated coordinator restart, bounded polling and recovery, and independently matched publication fixtures. They require no live credentials or workflow dispatch.

#### Operating the Protected Execution Console

**For the operator**

1. From the portfolio overview select **Open execution console**. The link opens the separate Cloudflare-protected origin in the same tab. Sign in with the authorised GitHub account; public visitors may explore the recorded results but are not permitted to execute tests.
2. Select a capability, browser coverage or cloud scenario as appropriate and review the selected scope. Full regression runs the standard functional suite and both API performance workloads; cloud browser execution is separate.
3. Select **Run execution**. The console follows the original workflow attempt automatically. Only one self-service execution can be active at a time; the disabled execution control and allowance message communicate why a new request is unavailable.
4. When the workflow completes, the recorded evidence is independently verified and published. The console automatically checks for publication; a successful workflow does not itself establish a passing assessment. The console distinguishes publication delay from unavailable evidence and shows headline results only when matching evidence is published. **View execution results** opens the exact recorded assessment; **View workflow run** opens the original GitHub Actions run for further investigation.
5. Use recent executions to revisit a previous request, or return from the results page using browser Back. Previously published evidence is rechecked rather than presented as a newly submitted publication.

The default allowance is five accepted requests per UTC day, including no more than two BrowserStack requests. The console displays the reset time in the operator's local time zone. The cloud allowance is part of, not additional to, the overall allowance. A minimum 60-second dispatch interval also applies. These limits concern this console, not direct GitHub Actions runs.

**For the maintainer**

- Keep the Access application scoped to all traffic on the production Worker (preview URLs remain disabled); do not configure public path overrides for private assets or APIs. Use the GitHub identity provider with an exact owner-email Allow policy and remove broader Allow rules. The application's audience tag must match the one configured in the Worker. Keep the GitHub OAuth application for identity separate from the dedicated GitHub App used for server-side dispatch.
- The GitHub App is installed only on this repository with Actions read/write and Contents read permissions (plus mandatory Metadata read). Its private signing key is stored solely as a Worker secret, in unencrypted PKCS#8 PEM format. Never commit it, place it in the public site, or print it in deployment logs.
- Required Worker bindings/secrets are `CONSOLE_ORIGIN`, `ACCESS_TEAM_ISSUER`, `ACCESS_AUDIENCE`, `ACCESS_OWNER_EMAIL`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_ACTOR` and `GITHUB_APP_PRIVATE_KEY`. Optional `ACCESS_OWNER_SUBJECT` binds a specific subject in addition to the email. Optional private numeric configuration `SELF_SERVICE_DAILY_LIMIT`, `SELF_SERVICE_BROWSERSTACK_DAILY_LIMIT` and `SELF_SERVICE_DISPATCH_INTERVAL_SECONDS` controls the server limits. Preserve the existing application and bindings on redeployment.
- For a branded sign-in experience, configure the Cloudflare-managed Access login page under Zero Trust > Reusable components > Custom pages. Use the dedicated [compact sign-in logo](docs/assets/brand/access-login-logo.svg) at `https://andrewdobbinsqa.github.io/playwright-automation/assets/brand/access-login-logo.svg` and the warm stone background (`#E8DED6`). The logo uses the original colour strip with a bounded aspect ratio for the managed sign-in card, alongside the configured organisation name. The asset is public branding only, separate from the protected Worker. Disable instant authentication for this application if a branded identity-provider selection page is desired; retain GitHub as the only allowed identity provider and keep the owner-only policy. The GitHub credential entry screen remains hosted by GitHub. Changing the organisation's Access login design applies to its Access applications; these visual settings do not grant access.

Deploy only from a clean, validated `main` checkout after post-merge CI has passed. With the existing Cloudflare account and Worker selected, build the private assets, then redeploy the same service rather than creating a second service or replacing its Durable Object:

```bash
git switch main
git pull --ff-only origin main
git status --short --branch
# Stop if the working tree is not clean.
npx --no-install tsx scripts/evidence/build-self-service-assets.ts &&
npx --yes wrangler@4.177.0 deploy --config self-service/wrangler.jsonc
```

The GitHub Pages workflow deploys the public homepage separately. A homepage-only change does not change the Worker API or its permissions. Rebuild and redeploy private assets when console or shared styling changes need to be reflected in the console.

After deployment, verify signed-out navigation to the Access sign-in flow, the denial of a non-owner identity, successful owner sign-in, and protection of private HTML, scripts and APIs. A signed-out GET must redirect to authentication or deny access; it must not return private content. Existing execution histories and published results should remain accessible to the owner. Check browser Back navigation, disabled controls and allowance feedback; validate automatic restriction messaging at the next genuine allowance boundary without spending additional executions solely to reproduce it.

**Troubleshooting:** An unavailable or uncertain workflow status is not evidence that a run was never dispatched. Use the existing status controls and consult the original workflow, if available; do not create a replacement request or remove a durable reservation to bypass uncertainty. If publication is delayed, check the original workflow and the GitHub Pages publication workflow. A failed publication can be reconciled using the established trusted Pages workflow on `main`; do not upload unverified results manually or widen authorisation to bypass an error.

On 30 December 2026, the owner verified live targeted Standalone UI on Chromium (10/10 passed), coordinated full regression (123 conventional passes, eight verified expected failures and zero unexpected failures across 131 functional executions; both API performance workloads passed), independent API performance (2/2 workloads passed) and BrowserStack Chrome Homepage (1/1 passed). All four execution routes linked to the corresponding independently published assessment. The overall five-execution allowance was enforced, and the post-#109 deployment preserved verified results, browser Back navigation and the allowance restriction message. Automated regressions cover the live allowance-message transition; confirmation at a future genuine live allowance boundary remains a separate check.

#### Controlled Publication Admission

The [publication policy](evidence/publication/publication-policy.ts) separates valid execution evidence from evidence authorised for public presentation. Only independently verified executions from the repository's `main` branch are eligible as published CI evidence. The allowed workflow identities, event types and scopes are explicit: Playwright full-suite push runs, allowlisted targeted functional manual runs, BrowserStack targeted manual runs, k6 full-suite manual runs and manually dispatched coordinated full regressions. Pull request merge refs, feature branches, forks, unsupported workflows and unverified or mismatched artifacts are rejected. A failed regression with valid evidence is eligible; completeness and success are not substitutes for trust.

The [publication preparation layer](evidence/publication/prepare-publication.ts) requires reference-checked ingestion and independently supplied authority observations before producing a published-mode projection in memory. The trusted publication orchestrator must verify the repository and run identity, workflow, event, ref, commit, attempt, completed status, exact artifact identity and downloaded archive digest against independent GitHub API metadata, and independently regenerate the full reference inventory at each recorded framework revision. A local run requires explicit approval. Both origins require a known clean framework revision and a known application revision and working tree state; a known dirty application is labelled as such, rather than presented as a clean revision. This accommodates recorded Toolshop setup changes without treating the application as an exact clean checkout. Duplicate CI run attempts and batches containing any rejected selection are rejected.

This policy does not authenticate an authority object by itself or acquire authoritative metadata. Those responsibilities remain with the trusted publication workflow. The 51 independent publication safeguards cover admission and reference-checked preparation, including rejection of otherwise valid PR evidence and preservation of the last complete execution alongside newer incomplete attempts.

#### Persistent Publication History

The [publication history layer](evidence/publication/publication-history.ts) prepares versioned admission records from the selected bounded evidence and inventory files. Each captured inventory must match the independently regenerated reference in full, and each execution must satisfy the publication policy. A record retains the validated standardised execution document, independently verified reference inventory, admission time and allowlisted authority observations (including the CI artifact digest where applicable). It does not retain raw workflow responses, reports, logs, screenshots, videos, credentials or downloaded ZIP contents.

The dedicated history records directory is retained on the trusted, evidence-only `execution-evidence` Git branch, outside the published site. Each execution has an immutable file. Rediscovery of the same record is idempotent and retains its original admission time; conflicting execution IDs and duplicate CI run attempts are rejected. Reopening retained receipts revalidates the evidence against its recorded reference inventory and admission observations, rather than using the current inventory or requiring a still-downloadable CI artifact. Receipt authenticity relies on the trusted archive ref and its authorised writers; an arbitrary file containing a CI authority object is not independent proof. The Pages workflow serializes its CI writers and pushes only fast-forward updates; a conflicting owner update prevents that workflow from deploying its earlier projection. Restrict archive branch writes to authorised owners and the trusted workflow and do not force-push the archive.

Projection revalidates all records and retains separate histories across scopes, sources, origins and revisions. The latest attempt and last complete result remain independent. The archive supports more than the 100-record private preview limit, with explicit initial operational limits of 1,000 records and 256 MiB total, and the existing per-file size limit. When a limit is reached, publication stops without deleting history; retention policy and archive segmentation can be addressed separately if required. The public site receives only the dashboard projection, never the history records or authority receipts. Thirty-one additional safeguards cover preparation, archive integrity, replay, conflicting records, size limits, historical revisions and incomplete attempts. The trusted deployment workflow connects this persistence and projection foundation to GitHub Actions and Pages. Its genuine main-branch deployment and owner-approved local publication still require operational verification.

#### Trusted CI Publication and GitHub Pages Deployment

The [GitHub Pages workflow](.github/workflows/pages.yml) runs from a clean checkout of `main` on relevant main pushes, completion of supported main-branch test workflows and manual main dispatch. The [CI publication entry point](scripts/evidence/publish-ci-dashboard.ts) reconciles the paginated GitHub Actions artifact listing rather than relying solely on the run that triggered deployment. The [independent GitHub metadata adapter](evidence/publication/github-artifacts.ts) checks the repository, head repository, branch, event, workflow path and identity, specific run attempt, commit and matching artifact ID and digest. Feature branches, PRs, forks, unrelated reports, expired artifacts and pending or cancelled runs do not become public evidence. The GitHub token is not provided to reference inventory discovery.

New eligible artifacts are downloaded using their independently observed IDs, bounded in size, checked against GitHub's SHA-256 digest and extracted using the [restricted ZIP reader](scripts/evidence/unpack-publication-artifact.py). It accepts only a standardised evidence JSON and its matching inventory companion, or in explicit coordinated mode one reservation/manifest pair with zero to two evidence/inventory pairs. ZIP paths, entry counts and compressed and aggregate uncompressed sizes are bounded; unsafe or unexpected entries are rejected and archive contents are never executed. [CI reconciliation](evidence/publication/reconcile-ci.ts) independently regenerates the inventory at the verified main-ancestor framework commit, validates the new selection and stages immutable history records. Identical retained artifacts require no repeated download or inventory discovery. An explicitly dirty CI framework capture is excluded only after checking the verified run and artifact identities, archive and association digests, semantic evidence, and confirming the otherwise-identical independently regenerated clean inventory at the same SHA. The original artifact remains in Actions and is identified in publication logs; no dirty admission receipt or dashboard result is written. Exact rediscovery of an exclusion within the same reconciliation is deduplicated. Unknown working tree states, additional inventory differences, conflicting artifacts or other validation failures still stop publication. Expired source artifacts do not remove previously admitted history.

The workflow automatically initialises or checks out the `execution-evidence` archive branch, stages a separate copy of the documentation, writes only the validated capability and coordinated regression projections to `execution-evidence/dashboard.json` within that site, and pushes persistent history without force before deploying. The workflow uses Actions read, contents write (for the history branch), Pages write and ID-token permissions. It does not commit generated documents to `main` or deploy raw evidence, inventory companions or admission receipts. Repository settings must allow its token to write the history branch and deploy to the existing GitHub Pages environment. A failed validation or conflicting history push prevents deployment; a successful history push followed by a failed Pages deployment can be reconciled by manually dispatching the workflow again on `main`. Every reconciliation catches up on retained, eligible artifacts; use manual dispatch if a publication job needs to be retried.

The 52 independent regressions cover GitHub metadata, bounded archive extraction and CI reconciliation with controlled inputs, including dirty-framework isolation alongside unrelated valid evidence, preserved history and fail-closed conflict handling. The 34 additional coordinated publication integration safeguards exercise the distinct workflow and restricted bundle extraction, mixed-archive reconciliation, dirty-regression exclusion, reserved identity conflicts and compact projection. The [combined history projection](evidence/publication/project-combined-history.ts) adds a backwards-compatible `fullRegressions` collection grouped by origin, retaining independent latest-attempt and last-complete pointers. It projects component and capability coverage, outcome counts and provenance without duplicating individual test details, reference inventories or authority receipts. Missing components retain reserved identities and expected coverage with null outcomes. Present components also contribute their genuine individual outcomes to the existing capability histories, once per original execution; unrelated independent runs are never used to fill missing coordinated coverage. Real publication from `main` is a separate integration check; feature-branch evidence is deliberately ineligible. Existing historical cards remain available during the transition.

The [full regression results destination](docs/full-regression.html) consumes only this compact projection. It keeps functional execution counts and k6 workload counts distinct, exposes passed, failed, verified expected failures and other observed outcomes, and differentiates missing component evidence from recorded incomplete components. Local and CI histories retain separate last-complete baselines and latest attempts, including complete failing assessments. Earlier regressions retain original identities, timestamps and provenance. Capability links identify both the regression and exact component execution; the capability page selects the matching full-scope record rather than substituting a newer independent execution. Missing or mismatched links explicitly report unavailability. Twenty-three additional dashboard safeguards exercise the overview destination, older projections, separate environments and denominators, incomplete versus missing evidence, historical disclosure, provenance, exact component links and inconsistent projections. Eight further presentation safeguards verify shared 2.5-second component animations, stable accessible totals, reduced-motion and observer fallbacks, lazy disclosures and concise timestamp labels. The full regression destination also appears in the shared site navigation, including a progressively enhanced compact menu on narrower viewports. Nineteen responsive navigation safeguards verify consistent links and current-page indicators, visible native links without enhancement, disclosure state, keyboard focus, dismissal and viewport transitions across the overview, capability and generated documentation pages.

[ADR-015 — Assess release readiness from coordinated regression evidence](docs/architecture/adr-015-evidence-backed-release-readiness.md) defines a versioned, rule-based assessment for the original independently validated full regression only. The additive projection records readiness and its rationale alongside the exact regression identity, completion time, capability findings and verified defect references; no score, release approval or change to the original evidence is implied. Unexpected functional failures or configured performance threshold breaches take precedence over incomplete or unverified evidence, then review findings such as expected failures, flaky tests, unexpected passes and retries. The full regression page exposes one of four headlines (Ready, Review required, Not ready or Insufficient evidence) and neutral capability labels, with supporting references and limitations. Ready indicates that the assessed regression criteria have been met, not that the release has been approved. The protected console displays only the headline from the exact published full regression, not standalone or preview results. Seven-day freshness is separate from the recorded assessment and current applicability requires the exact clean framework and application revision pair; a known dirty application is not a verified clean revision. BrowserStack remains separate. The original immutable publication records and independent admission controls are unchanged.


#### Explicit Local Evidence Publication

Local evidence is never published automatically. After the first successful main deployment establishes the archive branch, an authorised owner may clone the dedicated branch alongside the framework repository:

```bash
git clone --single-branch --branch execution-evidence \
  https://github.com/AndrewDobbinsQA/playwright-automation.git \
  ~/Projects/playwright-automation-evidence
mkdir -p ~/Projects/playwright-automation-evidence/records
```

From the clean framework checkout at the revision that originally captured the selected execution, synchronise the separate history checkout and explicitly approve one local evidence ID. The following example uses the repository's numeric GitHub ID, 1466991328, and the default ignored capture directory.

```bash
git -C ~/Projects/playwright-automation-evidence pull --ff-only
npx --no-install tsx scripts/evidence/approve-local-publication.ts \
  --approve "$EXECUTION_ID" ~/Projects/playwright-automation-evidence 1466991328
```

For a deliberately coordinated local full regression, use the same command with the explicit regression approval flag and the actual regression ID from its terminal manifest:

```bash
npx --no-install tsx scripts/evidence/approve-local-publication.ts \
  --approve-regression "$REGRESSION_ID" ~/Projects/playwright-automation-evidence 1466991328
```

Review and stage only `regressions/<regressionId>.json` in the history checkout for this operation. Do not independently approve its reserved component IDs.

The command independently discovers the reference inventory and verifies the captured pair or explicitly selected regression bundle and publication policy before adding an immutable record to the separate checkout. A dirty or different framework revision, missing application provenance or CI-origin artifact is rejected. It does not commit, push or deploy. Review the new record in the history checkout before staging and committing only that approved record, push without force, then manually dispatch Deploy GitHub Pages from `main`. All admitted records on the public repository's archive branch are accessible as repository data; never add raw logs, reports, credentials or unrelated files to that branch.

### Repository Structure

```text
playwright-automation/
├── .github/
│   └── workflows/
│       ├── browserstack.yml
│       ├── pages.yml
│       ├── performance.yml
│       └── playwright.yml
├── .vscode/
│   └── tasks.json
├── api/
│   ├── assertions/
│   │   ├── api.assertions.ts
│   │   ├── auth.assertions.ts
│   │   ├── product.assertions.ts
│   │   └── user.assertions.ts
│   ├── clients/
│   │   ├── AuthApi.ts
│   │   ├── ProductsApi.ts
│   │   └── UsersApi.ts
│   ├── types/
│   │   ├── auth.types.ts
│   │   ├── product.types.ts
│   │   └── user.types.ts
│   └── utils/
│       └── jwt.utils.ts
├── database/
│   ├── clients/
│   │   └── DatabaseClient.ts
│   ├── config/
│   │   └── database.config.ts
│   └── types/
│       ├── customer.types.ts
│       └── product.types.ts
├── docs/
│   ├── architecture/
│   │   ├── README.md
│   │   ├── adr-001-playwright-and-typescript.html
│   │   ├── adr-001-playwright-and-typescript.md
│   │   ├── adr-002-modular-automation-architecture.html
│   │   ├── adr-002-modular-automation-architecture.md
│   │   ├── adr-003-independent-testing-layers.html
│   │   ├── adr-003-independent-testing-layers.md
│   │   ├── adr-004-composable-fixtures-and-isolated-test-data.html
│   │   ├── adr-004-composable-fixtures-and-isolated-test-data.md
│   │   ├── adr-005-reproducible-application-environment.html
│   │   ├── adr-005-reproducible-application-environment.md
│   │   ├── adr-006-github-actions-continuous-integration.html
│   │   ├── adr-006-github-actions-continuous-integration.md
│   │   ├── adr-007-browserstack-remote-browser-execution.html
│   │   ├── adr-007-browserstack-remote-browser-execution.md
│   │   ├── adr-008-direct-database-validation.html
│   │   ├── adr-008-direct-database-validation.md
│   │   ├── adr-009-expected-failure-safeguards.html
│   │   ├── adr-009-expected-failure-safeguards.md
│   │   ├── adr-010-independent-performance-testing.html
│   │   ├── adr-010-independent-performance-testing.md
│   │   ├── adr-011-standardised-execution-evidence.html
│   │   ├── adr-011-standardised-execution-evidence.md
│   │   ├── adr-template.md
│   │   └── index.html
│   ├── assets/
│   │   ├── brand/
│   │   │   ├── colour-strip.svg
│   │   │   ├── favicon.svg
│   │   │   ├── portfolio-social-preview.png
│   │   │   └── sculpture.svg
│   │   ├── css/
│   │   │   ├── documentation-diagrams.css
│   │   │   ├── documentation.css
│   │   │   ├── execution-evidence.css
│   │   │   ├── performance.css
│   │   │   └── portfolio.css
│   │   ├── diagrams/
│   │   │   ├── ai-assisted-code-review.svg
│   │   │   ├── ai-assisted-contributor-development.svg
│   │   │   ├── ai-assisted-engineering-lifecycle.svg
│   │   │   ├── ai-assisted-evidence-lifecycle.svg
│   │   │   ├── ai-information-sharing.svg
│   │   │   ├── failure-investigation.svg
│   │   │   ├── homepage-test-flow.svg
│   │   │   ├── product-search-components.svg
│   │   │   ├── proportionate-review-validation.svg
│   │   │   ├── pull-request-lifecycle.svg
│   │   │   ├── temporary-customer-lifecycle.svg
│   │   │   ├── testing-layer-selection.svg
│   │   │   └── testing-pyramid.svg
│   │   ├── fonts/
│   │   │   ├── Inter-Medium.woff2
│   │   │   ├── Inter-Regular.woff2
│   │   │   ├── Inter-SemiBold.woff2
│   │   │   ├── InterDisplay-SemiBold.woff2
│   │   │   └── LICENSE.txt
│   │   ├── icons/
│   │   │   ├── capability-api.svg
│   │   │   ├── capability-db.svg
│   │   │   ├── capability-performance.svg
│   │   │   ├── capability-ui-api-db.svg
│   │   │   ├── capability-ui-api.svg
│   │   │   ├── capability-ui.svg
│   │   │   ├── docker.svg
│   │   │   ├── github.svg
│   │   │   ├── k6.svg
│   │   │   ├── playwright.svg
│   │   │   └── typescript.svg
│   │   ├── js/
│   │   │   ├── documentation-diagrams.js
│   │   │   ├── execution-evidence.js
│   │   │   ├── performance.js
│   │   │   └── portfolio.js
│   │   ├── technical-report-banner.png
│   │   └── technical-report-preview.png
│   ├── capabilities/
│   │   ├── api-performance.html
│   │   ├── combined-ui-api-database.html
│   │   ├── combined-ui-api.html
│   │   ├── standalone-api.html
│   │   ├── standalone-database.html
│   │   └── standalone-ui.html
│   ├── standards/
│   │   ├── automation-coding-standards.html
│   │   ├── automation-coding-standards.md
│   │   ├── contributor-onboarding-guide.html
│   │   ├── contributor-onboarding-guide.md
│   │   ├── pull-request-review-guidelines.html
│   │   ├── pull-request-review-guidelines.md
│   │   ├── responsible-ai-development-guidelines.html
│   │   └── responsible-ai-development-guidelines.md
│   ├── documentation.html
│   ├── index.html
│   ├── technical-report.html
│   └── technical-report.pdf
├── evidence/
│   ├── adapters/
│   │   ├── browserstack-results.ts
│   │   ├── browserstack-scope.ts
│   │   ├── functional-attempt.ts
│   │   ├── functional-history.ts
│   │   ├── k6-results.ts
│   │   ├── k6-scope.ts
│   │   ├── k6-summary.ts
│   │   ├── playwright-results.ts
│   │   └── playwright-scope.ts
│   ├── aggregation/
│   │   ├── aggregate-evidence.ts
│   │   └── types.ts
│   ├── capture/
│   │   ├── artifact-file.ts
│   │   ├── derive-completeness.ts
│   │   ├── execution-context.ts
│   │   ├── execution-provenance.ts
│   │   ├── inventory-association.ts
│   │   ├── repository-revision.ts
│   │   └── write-evidence.ts
│   ├── dashboard/
│   │   └── build-dashboard.ts
│   ├── ingestion/
│   │   ├── ingest-evidence.ts
│   │   └── read-artifact.ts
│   ├── inventory/
│   │   ├── browserstack-discovery.ts
│   │   ├── browserstack-inventory.ts
│   │   ├── browserstack-scenarios.ts
│   │   ├── capability-classification.ts
│   │   ├── generate-inventory.ts
│   │   ├── inventory-validator.ts
│   │   ├── performance-inventory.ts
│   │   ├── playwright-inventory.ts
│   │   ├── playwright-metadata.ts
│   │   ├── scope-selection.ts
│   │   ├── test-identity.ts
│   │   └── types.ts
│   ├── publication/
│   │   ├── github-artifacts.ts
│   │   ├── prepare-publication.ts
│   │   ├── publication-history.ts
│   │   ├── publication-policy.ts
│   │   └── reconcile-ci.ts
│   ├── schemas/
│   │   └── execution-evidence.v1.schema.json
│   ├── types/
│   │   ├── capability-evidence.ts
│   │   ├── common.ts
│   │   ├── execution-evidence.ts
│   │   ├── functional-result.ts
│   │   ├── performance-result.ts
│   │   ├── provenance.ts
│   │   └── scope.ts
│   └── validation/
│       ├── evidence-validator.ts
│       ├── execution-envelope.ts
│       ├── functional-outcomes.ts
│       ├── inventory-coverage.ts
│       ├── performance-outcomes.ts
│       ├── performance-thresholds.ts
│       ├── provenance-validator.ts
│       ├── schema-validator.ts
│       ├── semantic-errors.ts
│       └── semantic-validator.ts
├── fixtures/
│   ├── api.fixture.ts
│   ├── auth.fixture.ts
│   ├── combined.fixture.ts
│   └── database.fixture.ts
├── helpers/
│   ├── assertions.ts
│   ├── expected-failure-assessment.ts
│   └── expected-failure.ts
├── reporters/
│   ├── browserstack-discovery.reporter.ts
│   ├── execution-evidence.reporter.ts
│   ├── expected-failure.reporter.ts
│   └── inventory-discovery.reporter.ts
├── pages/
│   ├── AccountPage.ts
│   ├── LoginPage.ts
│   ├── ProductDetailsPage.ts
│   ├── ProfilePage.ts
│   └── ProductsPage.ts
├── performance/
│   ├── clients/
│   │   └── ProductsClient.ts
│   ├── config/
│   │   ├── performance.config.ts
│   │   ├── scenario-definitions.ts
│   │   └── scenario-options.ts
│   ├── evidence/
│   │   ├── catalogue-browsing.ts
│   │   ├── product-details.ts
│   │   └── summary.ts
│   ├── helpers/
│   │   └── response-checks.ts
│   ├── tests/
│   │   └── api/
│   │       ├── catalogue-browsing.ts
│   │       └── product-details.ts
│   └── tsconfig.json
├── scripts/
│   ├── evidence/
│   │   ├── aggregate-local.ts
│   │   ├── approve-local-publication.ts
│   │   ├── preview-dashboard.ts
│   │   ├── publish-ci-dashboard.ts
│   │   ├── run-performance.ts
│   │   └── unpack-publication-artifact.py
│   └── build_documentation.py
├── tests/
│   ├── api/
│   │   ├── auth/
│   │   │   ├── login.spec.ts
│   │   │   ├── account-lockout.spec.ts
│   │   │   ├── profile.spec.ts
│   │   │   ├── refresh.spec.ts
│   │   │   └── logout.spec.ts
│   │   └── products/
│   │       ├── catalogue.spec.ts
│   │       ├── filtering.spec.ts
│   │       ├── price-filtering.spec.ts
│   │       ├── rental-filtering.spec.ts
│   │       ├── combined-filtering.spec.ts
│   │       ├── sorting.spec.ts
│   │       ├── details.spec.ts
│   │       ├── related.spec.ts
│   │       └── search.spec.ts
│   ├── combined/
│   │   ├── customer/
│   │   │   ├── account.spec.ts
│   │   │   └── profile.spec.ts
│   │   └── products/
│   │       └── details.spec.ts
│   ├── database/
│   │   └── products/
│   │       └── catalogue-integrity.spec.ts
│   ├── framework/
│   │   ├── evidence/
│   │   │   ├── aggregate-evidence.spec.ts
│   │   │   ├── browserstack-adapter.spec.ts
│   │   │   ├── browserstack-discovery.spec.ts
│   │   │   ├── browserstack-inventory.spec.ts
│   │   │   ├── capability-classification.spec.ts
│   │   │   ├── capture-artifacts.spec.ts
│   │   │   ├── browserstack-ci-selection.spec.ts
│   │   │   ├── dashboard.spec.ts
│   │   │   ├── execution-context.spec.ts
│   │   │   ├── evidence-ingestion.spec.ts
│   │   │   ├── evidence-validator.spec.ts
│   │   │   ├── fixtures/
│   │   │   │   ├── browserstack-evidence.ts
│   │   │   │   ├── performance-evidence.ts
│   │   │   │   ├── playwright-evidence.ts
│   │   │   │   └── semantic-evidence.ts
│   │   │   ├── functional-attempt.spec.ts
│   │   │   ├── functional-outcomes.spec.ts
│   │   │   ├── github-publication.spec.ts
│   │   │   ├── inventory-association.spec.ts
│   │   │   ├── inventory-coverage.spec.ts
│   │   │   ├── inventory-integration.spec.ts
│   │   │   ├── inventory-validator.spec.ts
│   │   │   ├── k6-adapter.spec.ts
│   │   │   ├── performance-inventory.spec.ts
│   │   │   ├── performance-outcomes.spec.ts
│   │   │   ├── playwright-adapter.spec.ts
│   │   │   ├── playwright-inventory.spec.ts
│   │   │   ├── playwright-metadata.spec.ts
│   │   │   ├── schema-assertions.ts
│   │   │   ├── schema-capability.spec.ts
│   │   │   ├── schema-functional.spec.ts
│   │   │   ├── schema-performance.spec.ts
│   │   │   ├── schema-scope.spec.ts
│   │   │   ├── schema-validator.spec.ts
│   │   │   ├── scope-selection.spec.ts
│   │   │   ├── prepare-publication.spec.ts
│   │   │   ├── publication-archive.spec.ts
│   │   │   ├── publication-history.spec.ts
│   │   │   ├── publication-policy.spec.ts
│   │   │   ├── reconcile-ci-publication.spec.ts
│   │   │   ├── semantic-foundation.spec.ts
│   │   │   ├── semantic-validator.spec.ts
│   │   │   ├── test-identity.spec.ts
│   │   │   ├── type-contract.ts
│   │   │   └── write-evidence.spec.ts
│   │   ├── expected-failure.spec.ts
│   │   └── probes/
│   │       └── expected-failure.probe.ts
│   └── ui/
│       ├── auth.spec.ts
│       ├── homepage.spec.ts
│       └── products.spec.ts
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
├── package-lock.json
├── browserstack.yml
├── playwright.browserstack.config.ts
├── playwright.browserstack-evidence.config.ts
├── playwright.config.ts
├── playwright.evidence.config.ts
├── playwright.framework.config.ts
├── playwright.framework-probe.config.ts
├── tsconfig.json
└── README.md
```

UI, API, combined and database specifications are discovered independently by their respective Playwright projects. Framework regression tests and child probes use separate configurations and are excluded from application test discovery.

Performance test specifications reside under `performance/tests/` and use k6 rather than Playwright test discovery. Raw performance artefacts are stored separately under the ignored `performance-results/` directory. Opt-in standardised execution evidence is stored under the ignored `evidence-results/` directory.

### Design Principles

- Separation of test scenarios and reusable page interactions.
- Stable, meaningful element locators.
- Preference for semantic locators and dedicated test identifiers.
- Condition-based assertions using Playwright's auto-waiting capabilities.
- Explicit validation of positive and negative application behaviour.
- Parameterised testing to reduce duplication and improve coverage extensibility.
- Reusable assertion helpers for common validation requirements.
- Order-independent collection validation where result ordering is not a functional requirement.
- Environment-specific configuration separated from test logic.
- Strict TypeScript type checking.
- Runtime response validation and cross-endpoint data consistency checks.
- Explicit authentication token management.
- Test isolation through independently provisioned customer accounts.
- Fixture composition to separate reusable test prerequisites from behavioural assertions.
- Automated test data cleanup with explicit failure reporting.
- Explicit defect traceability for known expected failures.
- Incremental abstraction driven by genuine reuse requirements.
- Independent performance execution with explicit workload models, lightweight response correctness checks, isolated warm-up measurements and baseline-informed thresholds.

## Getting Started

### Prerequisites

- Git
- Node.js 24 (matching the CI environment)
- npm 11 (with support for project-level installation script policies)
- Docker and Docker Compose for local Toolshop provisioning
- Grafana k6 2.4.0 (required only for API performance testing; matching the validated CI runtime)

Ensure Docker is running before attempting to provision the local application environment.

### Installation

Clone the repository:

```bash
git clone https://github.com/AndrewDobbinsQA/playwright-automation.git
cd playwright-automation
```

Install the project dependencies:

```bash
npm ci
```

Dependency versions are managed through the committed lockfile to ensure reproducible installation. Third-party installation scripts are reviewed before approval. The `protobufjs` post-install script is explicitly denied through the project-level `allowScripts` policy because it performs advisory version checks rather than required installation tasks.

Install the supported Playwright browsers:

```bash
npx playwright install chromium firefox webkit
```

On supported Linux environments, browser system dependencies can also be installed using:

```bash
npx playwright install --with-deps chromium firefox webkit
```

Browser installation is not required when executing only the browser-independent API or database projects, the independent framework regression suite or the k6 API performance workloads.

For local performance testing on macOS, install k6 using Homebrew:

```bash
brew install k6
k6 version
```

The initial implementation has been validated locally with k6 v2.4.0 on Apple Silicon and in CI with the pinned v2.4.0 Linux runtime. Homebrew installs the available formula version, which may differ from the pinned CI version. For other platforms or version-specific installation instructions, refer to the [official k6 documentation](https://grafana.com/docs/k6/latest/).

The k6 executable is installed separately from the npm dependencies. The `@types/k6` development dependency provides TypeScript definitions, not the runtime itself.

## Environment Configuration

Create a local environment configuration file using the supplied template:

```bash
cp .env.example .env
```

Configure the following environment variables:

| Variable | Description |
| --- | --- |
| `BASE_URL` | Base URL of the Toolshop frontend. Optional; defaults to `http://localhost:4200`. |
| `API_BASE_URL` | Base URL of the Toolshop REST API. Optional; defaults to `http://localhost:8091`. |
| `TEST_USER_EMAIL` | Email address of a valid test customer. |
| `TEST_USER_PASSWORD` | Password of the test customer. |
| `TEST_ADMIN_EMAIL` | Email address of a valid test administrator. |
| `TEST_ADMIN_PASSWORD` | Password of the test administrator. |
| `DB_HOST` | Database host; defaults to `127.0.0.1`. |
| `DB_PORT` | Database TCP port; defaults to `3306`. |
| `DB_NAME` | Database name; defaults to `toolshop`. |
| `DB_USER` | Database username; required for standalone database tests and database-enabled combined scenarios. |
| `DB_PASSWORD` | Database password; required for standalone database tests and database-enabled combined scenarios. |
| `BROWSERSTACK_USERNAME` | BrowserStack account username; required for cloud execution only. |
| `BROWSERSTACK_ACCESS_KEY` | BrowserStack access key; required for cloud execution only. |

Example configuration:

```dotenv
# Application URLs (optional - defaults defined in configuration and API fixture)
BASE_URL=http://localhost:4200
API_BASE_URL=http://localhost:8091

# Test user credentials
TEST_USER_EMAIL=your-test-email@example.com
TEST_USER_PASSWORD=your-test-password

# Test administrator credentials
TEST_ADMIN_EMAIL=your-admin-email@example.com
TEST_ADMIN_PASSWORD=your-admin-password

# Database connection
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=toolshop
DB_USER=your-database-username
DB_PASSWORD=your-database-password

# BrowserStack credentials (cloud execution only)
BROWSERSTACK_USERNAME=your_browserstack_username
BROWSERSTACK_ACCESS_KEY=your_browserstack_access_key
```

### Test Account Credentials

The Toolshop application provides predefined customer and administrator accounts.

Available test users and their credentials are documented in the [Practice Software Testing documentation](https://testsmith-io.github.io/practice-software-testing/#/).

Select suitable customer and administrator accounts and configure the corresponding email addresses and passwords in your local `.env` file.

The supplied credentials must correspond to valid accounts in the target application environment. When using a locally provisioned Toolshop instance, ensure the database has been seeded before executing authentication tests.

Administrator credentials are required for administrator profile validation, account lockout counter verification and temporary customer provisioning and cleanup workflows.

### Database Credentials

For local execution, configure the database username and password to match the MariaDB service in the pinned Toolshop Docker Compose configuration. Use the application database account rather than the root account. The database port must be accessible from the automation runner. The initial database suite requires a migrated and seeded database but does not require the frontend or REST API to be running during execution.

### Execution Requirements

| Test coverage | Customer credentials | Administrator credentials | Database credentials |
| --- | --- | --- | --- |
| Complete test suite | Required | Required | Required |
| Complete UI suite | Required | Not required | Not required |
| Product catalogue API suite | Not required | Not required | Not required |
| Authentication API suite | Required | Required | Not required |
| Combined suite | Not required | Required | Required |
| Database suite | Not required | Not required | Required |
| k6 API performance suite | Not required | Not required | Not required |

Authentication fixtures validate required environment variables when consumed and provide explicit error messages when configuration is missing.

Individual scenarios may require fewer credentials than the complete suite.

The performance layer reads `API_BASE_URL` from the environment supplied to the k6 process (default: `http://localhost:8091`). Unlike the Playwright configuration, it does not load the repository's `.env` file automatically. The initial unauthenticated catalogue endpoints require neither test account credentials nor direct runner-side database credentials.

### Credential Management

Local environment files are excluded from version control. CI test account credentials are supplied through GitHub Actions secrets. Database connection credentials are obtained from the provisioned MariaDB container, with the password masked before export to the workflow environment.

Credentials should not be hardcoded in test specifications or committed to the repository.

Temporary customer credentials are generated dynamically during test execution.

## Test Environment

The framework targets a locally running Toolshop application by default.

A dedicated application environment provides a consistent application baseline, predictable seeded test data, reduced reliance on external services and isolation from other users of the publicly hosted application.

Both local development and continuous integration use the same pinned revision of the Sprint 5 application.

Authentication API and combined customer tests include stateful operations such as customer registration, account lockout, token invalidation and customer deletion. Execute these tests against a dedicated test environment rather than a production system or shared public application.

Performance workloads must also target a privately provisioned or otherwise explicitly authorised test environment. Do not direct these workloads at the publicly hosted Toolshop demonstration application.

### Application Architecture

The Docker-based application environment consists of the following services:

| Service | Purpose |
| --- | --- |
| Angular | Application frontend |
| Laravel | Application REST API |
| MariaDB | Application database |
| Nginx | Web server and request routing |
| phpMyAdmin | Database administration interface |

Additional services provided by the upstream Toolshop repository, including Cron and Mailcatcher, are not required for the current automated test coverage.

### Initial Application Setup

The following provisioning sequence is intended for a fresh Toolshop installation and follows the implementation validated in GitHub Actions.

Clone the Toolshop repository into a separate directory alongside the automation repository:

```bash
cd ..
git clone https://github.com/testsmith-io/practice-software-testing.git
cd practice-software-testing
```

The resulting directory structure should resemble:

```text
Projects/
├── playwright-automation/
└── practice-software-testing/
```

Check out the pinned application revision:

```bash
git checkout ae7caecb811dd8952c09d997e69be7cb946ecd44
```

Configure the Sprint 5 application environment:

```bash
echo "SPRINT=sprint5" > .env
```

This configuration file belongs to the Toolshop repository and is separate from the automation framework's `.env` file.

Start the database and Laravel API containers:

```bash
docker compose up -d --build mariadb laravel-api
```

Install the PHP dependencies:

```bash
docker compose run --rm composer
```

Configure the Laravel directory permissions:

```bash
docker compose exec -T -u root laravel-api sh -c \
  'chown -R 1000:82 storage bootstrap/cache'
```

Verify that the required directories are writable:

```bash
docker compose exec -T laravel-api sh -c \
  'test -w storage/logs && test -w storage/framework/views && test -w bootstrap/cache && echo "Laravel directories are writable"'
```

Check that the database is ready before proceeding:

```bash
docker compose exec -T mariadb mariadb-admin ping --silent
```

If the database is not yet responding, wait briefly and repeat the command.

Execute the database migrations and seed the application with test data:

```bash
docker compose exec -T laravel-api php artisan migrate --force
docker compose exec -T laravel-api php artisan db:seed --force
```

Start the remaining application services:

```bash
docker compose up -d --build phpmyadmin web angular-ui
```

The upstream Nginx configuration references the phpMyAdmin service, so it is included in the provisioning process even though it is not directly required by the automated tests.

Allow sufficient time for the frontend to compile and the application services to become available.

### Application Readiness

Verify that the frontend and API are accessible:

| Service | URL |
| --- | --- |
| Toolshop frontend | http://localhost:4200 |
| Toolshop API | http://localhost:8091 |
| API documentation | http://localhost:8091/api/documentation |
| MariaDB (TCP) | `127.0.0.1:3306` |

Application readiness can also be checked from the command line:

```bash
curl --fail --silent --output /dev/null http://localhost:4200/
curl --fail --silent --output /dev/null http://localhost:8091/products
```

Both commands should complete successfully.

Check the status of the application containers:

```bash
docker compose ps
```

If the application is not responding as expected, inspect the relevant container logs:

```bash
docker compose logs --tail=50 web
docker compose logs --tail=50 angular-ui
docker compose logs --tail=50 laravel-api
docker compose logs --tail=50 mariadb
```

Once the application is available, return to the automation repository:

```bash
cd ../playwright-automation
```

Ensure the automation framework's environment variables are configured before executing the tests.

### Managing the Local Environment

The initial provisioning process does not need to be repeated before every test execution.

#### Daily Shutdown

From the Toolshop repository, stop the existing application containers:

```bash
cd ~/Projects/practice-software-testing
docker compose stop
```

Adjust the path to match your local checkout. Once the containers have stopped, Docker Desktop can be quit if it is no longer required.

#### Daily Startup

On macOS, start Docker Desktop:

```bash
open -a Docker
```

Wait for the Docker engine to become available. Verify readiness using:

```bash
docker info
```

On other platforms, start the Docker engine using the appropriate platform-specific procedure.

Restart the existing application containers:

```bash
cd ~/Projects/practice-software-testing
docker compose start
docker compose ps
```

Repeat the frontend and API readiness checks described above before running tests. Return to the automation repository when the application is ready.

`docker compose stop` preserves the existing containers and database data. Migrations and seeding do not need to be repeated during normal daily restarts. `docker compose down` removes containers and networks, while `docker compose down -v` can also remove database volumes and their data. Avoid these commands for routine shutdown when preserving the existing environment is the objective.

### Platform Compatibility

The provisioning sequence above follows the implementation validated by GitHub Actions on Ubuntu.

Local test execution has also been validated against a Docker-based Toolshop environment on macOS using Chromium and WebKit for standalone UI and combined testing, alongside the browser-independent API project. The existing macOS environment uses a simplified Nginx configuration that does not require phpMyAdmin.

The exact initial provisioning sequence documented above has not yet been independently validated from a fresh installation on macOS. Host-specific Docker configuration and filesystem permissions may require adjustments depending on the operating system.

The automation framework does not currently start the application automatically during local test execution.

## Running Tests

Ensure the Toolshop application is running and the required environment variables are configured before executing the test suite.

All commands in this section should be executed from the automation repository.

### Execute the Complete Test Suite

```bash
npx playwright test
```

The complete suite includes three standalone UI browser projects, three combined browser projects and the dedicated API and database projects.

This command does not execute the independent framework regression scenarios or k6 performance workloads.

### Execute Framework Regression Tests

```bash
npm run test:framework
```

The independent framework regression suite comprises 2,022 scenarios: ten expected-failure safeguards, 152 evidence schema regression tests, 154 expected execution inventory safeguards, 315 semantic and integration safeguards, 301 capture, adapter and cloud selection safeguards, 37 aggregation safeguards, 34 inventory association safeguards, 56 controlled ingestion safeguards, 201 dashboard projection and presentation safeguards, 51 publication admission safeguards, 31 persistent history safeguards, 52 trusted publication integration safeguards, 40 response-time interval safeguards, 46 granular response-time capture safeguards, 58 coordinated regression contract safeguards, 30 coordinated regression capture and orchestration safeguards, 23 coordinated CI capture safeguards, 39 coordinated regression publication safeguards, 34 coordinated publication integration safeguards, 19 responsive site navigation safeguards, 20 historical evidence retirement safeguards, 4 capability coverage presentation safeguards, 11 portfolio interaction feedback safeguards, 15 historical trend comparison safeguards, 15 historical outcome projection safeguards, 13 historical performance projection safeguards, 17 historical dashboard integration safeguards, 44 historical trend presentation safeguards, 51 self-service execution contract safeguards, 15 targeted functional workflow safeguards, 30 self-service server security safeguards, 32 durable execution and publication correlation safeguards 40 protected console and operator interaction safeguards and 32 subsequent live-publication, historical status, console feedback, portfolio entry-point and shared console navigation safeguards. It requires installed Node.js dependencies and Python 3 for the bounded publication ZIP extraction regressions, but does not require Toolshop, Docker, browsers, database connectivity or application credentials. See [Expected Failures and Defect Traceability](#expected-failures-and-defect-traceability) and [Execution Evidence Architecture](#execution-evidence-architecture). The nine compile-time evidence contract assertions are evaluated separately by `npx tsc --noEmit`.

### Execute API Performance Tests

```bash
npm run test:performance
```

Execute either workload independently:

```bash
npm run test:performance:catalogue
npm run test:performance:product-details
```

These commands require the standalone k6 runtime and a running, migrated and seeded Toolshop API. They do not require browser installation, test account credentials or direct database connectivity from the runner. The combined npm command runs the two workloads sequentially and does not start the second if the first fails. See [API Performance Testing](#api-performance-testing) for configuration, metrics and CI behaviour.

### Capture Standardised Execution Evidence

Standardised evidence capture is opt-in and does not replace the existing execution commands or CI workflows. Run the following commands from the framework repository root with the relevant Toolshop services running. Set the application checkout path to the actual local repository (adjust the example if necessary):

```bash
export EVIDENCE_APPLICATION_ROOT="$HOME/Projects/practice-software-testing"
```

If the application checkout path is omitted, its revision is recorded as unknown. A dirty checkout is explicitly identified as dirty; evidence capture does not make it clean or eligible for publication.

#### Playwright evidence

Capture the complete configured standard functional regression:

```bash
npx playwright test --config=playwright.evidence.config.ts
```

For targeted coverage, the declared scope must match the selected tests. For example, capture the complete standalone API project:

```bash
EVIDENCE_SCOPE='{"source":"playwright","mode":"targeted","projects":["api"]}' \
  npx playwright test --config=playwright.evidence.config.ts --project=api
```

For a subset of a project, include its canonical test identities in `scope.testIds` (the `testIds` array in the scope JSON) and use corresponding Playwright specification and title filters. Discovery-only runs and mismatched scopes cannot produce valid captured execution evidence. Scope reconciliation guards evidence capture; it is not a mechanism for preventing Playwright from executing selected tests.

#### BrowserStack evidence

Capture one supported browser/scenario combination. With BrowserStack credentials stored in the local ignored `.env` file, load that file before the SDK starts:

```bash
EVIDENCE_SCOPE='{"source":"browserstack","mode":"targeted","project":"browserstack-chrome-windows","scenario":"homepage"}' \
  node --env-file=.env ./node_modules/.bin/browserstack-node-sdk playwright test \
  --config=playwright.browserstack-evidence.config.ts \
  --project=browserstack-chrome-windows tests/ui/homepage.spec.ts \
  --grep 'homepage loads successfully$' --workers=1 --retries=0
```

The SDK requires its credentials in the environment before Playwright loads its configuration. Do not commit credentials or print them in diagnostic output. Cloud execution consumes the associated BrowserStack allowance.

#### k6 evidence

Capture both configured workloads, or explicitly select an individual scenario:

```bash
npm run test:performance:evidence
npm run test:performance:evidence -- catalogue-browsing
npm run test:performance:evidence -- product-details
npm run test:performance:evidence -- --retain-diagnostics
```

The evidence command requires the standalone k6 runtime. It preserves the configured workload definitions and distinguishes performance threshold failures from interruptions or startup failures. Unlike the existing combined performance command, it continues to the next selected workload following a completed threshold-failing assessment. The evidence command now collects the native JSON metric stream for each selected workload by default. Without the optional leading `--retain-diagnostics` flag, granular metrics are written to the private temporary capture directory and removed during normal finalisation, while console output continues to stream directly. With the flag (as used by CI), the same stream and console logs are retained under `performance-results/` using the existing filenames; the normalised assessment is appended to each log and existing output filenames are rejected rather than overwritten. No second raw stream is needed. If granular observations are absent, malformed, exceed the capture bounds or disagree with a valid workload summary, the command reports a capture failure and exits unsuccessfully while retaining the independently validated summary and native outcome without an interval series. It does not turn a capture failure into a performance threshold breach, discard otherwise valid observations or publish raw request data through the dashboard. Workloads without a valid summary cannot acquire a series from raw points alone.

Each successfully validated capture writes its own JSON file to `evidence-results/` and a matching inventory companion to `evidence-results/inventories/`. Both paths and the execution coverage are reported in the terminal. The separate Playwright and BrowserStack evidence configurations retain their own native HTML reports for diagnostics. No command above publishes results to GitHub Pages or changes the capability pages. Use the reported scope, outcome, completeness and provenance together when interpreting the evidence.

#### Coordinated full regression evidence

With the actual application checkout configured as above, all required Toolshop services running, the configured Playwright browsers installed and the standalone k6 runtime available, capture a deliberately coordinated full regression:

```bash
npm run test:regression:evidence
npm run test:regression:evidence -- --retain-diagnostics
```

The runner reserves both component identities in `evidence-results/regressions/plans/<regressionId>.json`, runs the full functional suite followed by both independent k6 workloads, and saves the reconciled terminal manifest to `evidence-results/regressions/<regressionId>.json`. Component evidence and its associated inventories retain their existing paths. The plan, manifest and component files remain private ignored capture artifacts. No targeted BrowserStack combinations or framework safeguards are executed by this command. The optional diagnostics flag retains the native k6 metrics and logs under the same exclusive-output rules described above. A nonzero result indicates a failed or incomplete run or a capture problem; consult the individual component evidence for the precise measured outcomes. This command does not publish evidence; existing independent capture commands remain available.

#### Coordinated CI regression evidence

The manually dispatched [Full Regression Tests workflow](.github/workflows/full-regression.yml) provisions one pinned Toolshop environment on Ubuntu, validates both TypeScript projects and the framework regression suite, installs all three browser engines and the pinned k6 runtime, then runs the same coordinated command with retained diagnostics. It is independent of the ordinary Playwright, BrowserStack and API-only performance workflows: it does not run automatically on pushes or pull requests. The performance workloads run after functional testing in the full application environment, rather than the API-only environment used by the independent performance workflow.

Full regression CI uses a [workflow-specific Toolshop Compose override](.github/compose/toolshop-full-regression.yml) to install frontend dependencies using the committed lockfile and start the installed Angular CLI without rewriting the tracked application version file. The Toolshop commit and actual Git working tree status are recorded before and after the regression. These diagnostics do not override the execution evidence's independent provenance checks: unexpected checkout changes remain visible as dirty. Local development and the independent execution workflows retain their existing startup behaviour.

The [CI capture validator](scripts/evidence/verify-full-regression-ci.ts) independently observes the checkout and run metadata, checks the original reservation and terminal manifest, requires exactly the reserved evidence/inventory pairs that are present, and reconciles their integrity and coverage. Missing components remain explicit; unrelated documents, multiple manifests, unsafe paths and conflicting associations are rejected. A completed but failing regression can retain validated evidence while the workflow remains unsuccessful. Validation failure prevents the coordinated evidence artifact from being uploaded. Native Playwright reports, k6 diagnostics and runtime metadata remain separate from the normalised evidence artifact.

The single artifact is named `full-regression-execution-evidence-<runId>-<runAttempt>` and retains its original reservation, terminal manifest and any validated associated component pairs for 30 days. The workflow has read-only repository permissions and does not publish results or modify the evidence history branch. Its completion on main triggers the separate trusted Pages workflow, which independently verifies authority and reconciles eligible coordinated and independent artifacts.

### Generate a Local Aggregate Preview

Select one or more existing execution IDs from successfully captured evidence/inventory pairs. Supply the identifiers without the `.json` extension:

```bash
npx tsx scripts/evidence/aggregate-local.ts "$EXECUTION_ID"
```

Set `EXECUTION_ID` to an actual identifier from the capture output; additional IDs can be supplied as separate arguments. Legacy captures without their original inventory companion are rejected. The command does not execute application tests, alter the evidence documents, select a release baseline or publish results. It reports the generated preview file under `evidence-results/aggregates/` and the number of executions and capabilities represented. The recorded origin and scope of each execution are retained even when several sources are aggregated together.

### Preview Dynamic Capability Pages

From the repository root, supply one or more explicit execution IDs with their original associated inventory companions:

```bash
npx tsx scripts/evidence/preview-dashboard.ts "$EXECUTION_ID"
```

The command prints a Python HTTP server command for the generated private preview directory. Run the printed command and open [http://127.0.0.1:8766/](http://127.0.0.1:8766/) on the same machine. Navigate to any capability page. Stop the server with Ctrl+C.

Each invocation generates a new preview snapshot from the selected IDs; include previously selected IDs when you want their history to remain visible together with new executions.

To preview the complete admitted history, including coordinated full regression manifests, specify a separate synchronised publication-history checkout and the trusted repository ID:

```bash
npx tsx scripts/evidence/preview-dashboard.ts --history ../playwright-automation-evidence 1466991328
```

This mode revalidates the same independent and coordinated records used by trusted publication, labels the result as a private preview and writes only to a new ignored preview directory. It never updates the publication checkout, admits evidence or deploys Pages. The explicit capture-ID mode still uses the original associated captures and does not infer coordinated regression manifests from their components.

To review unpublished local captures alongside the admitted history, explicitly select one or more independent execution IDs or coordinated regression IDs:

```bash
npx tsx scripts/evidence/preview-dashboard.ts --history ../playwright-automation-evidence 1466991328 \
  --execution "$EXECUTION_ID" --regression "$REGRESSION_ID"
```

Either selector may be repeated. A coordinated run must be selected by its manifest ID, not its component execution IDs. The preview revalidates the original capture associations, reservation and manifest, rejects identity conflicts (including reserved missing components), and combines the inputs only in memory. Unpublished captures may have a dirty framework revision; they remain ineligible for publication where the normal admission policy requires a clean revision. No admission receipts are created and the publication history checkout is unchanged.

Serve only on loopback. The original documentation directory and evidence artefacts remain unchanged. A capability with no selected evidence displays an explicit unavailable state and retains its independent link to the historical archive. The preview is not a publication command.

### Execute UI Tests Only

```bash
npx playwright test --project=chromium --project=firefox --project=webkit
```

### Execute API Tests Only

```bash
npx playwright test --project=api
```

API tests do not require browser installation. The target API must be running, and customer and administrator credentials must be configured when executing the complete API suite.

### Execute Database Tests Only

```bash
npx playwright test --project=database
```

Database tests require a reachable, migrated and seeded MariaDB instance and configured database credentials. Browser installation and test account credentials are not required.

### Execute Combined Tests Only

```bash
npx playwright test --project=combined-chromium --project=combined-firefox --project=combined-webkit
```

Combined customer scenarios require administrator credentials for temporary customer provisioning and cleanup. The product details scenario does not require account credentials. The product details and both customer profile scenarios require database credentials; the customer account login scenario does not.

### Execute Product Catalogue API Tests

```bash
npx playwright test tests/api/products/ --project=api
```

Product catalogue API tests are read-only and do not require test account credentials.

### Execute Authentication API Tests

```bash
npx playwright test tests/api/auth/ --project=api
```

The complete authentication API suite requires valid customer and administrator credentials.

Temporary customer accounts are provisioned and removed automatically by the relevant fixtures.

### Execute Tests Against a Specific Browser

```bash
npx playwright test --project=chromium
npx playwright test --project=firefox
npx playwright test --project=webkit
```

### Execute Tests Against Multiple Browsers

```bash
npx playwright test --project=chromium --project=webkit
```

### Execute Local Regression Without Firefox

```bash
npx playwright test \
  --project=chromium \
  --project=webkit \
  --project=api \
  --project=database \
  --project=combined-chromium \
  --project=combined-webkit
```

This command executes the Chromium and WebKit standalone UI and combined projects alongside the complete API and database projects. It is useful when local Firefox compatibility prevents execution of the complete configured suite.

### Execute a Specific Test File

```bash
npx playwright test tests/ui/auth.spec.ts
```

To execute a specific product catalogue API spec file:

```bash
npx playwright test tests/api/products/search.spec.ts --project=api
```

To execute a specific authentication API spec file:

```bash
npx playwright test tests/api/auth/refresh.spec.ts --project=api
```

To execute a specific combined spec file:

```bash
npx playwright test tests/combined/customer/profile.spec.ts --project=combined-chromium
```

To execute the catalogue integrity database spec:

```bash
npx playwright test tests/database/products/catalogue-integrity.spec.ts --project=database
```

### Execute Tests in Headed Mode

```bash
npx playwright test --project=chromium --headed
```

### Launch Playwright UI Mode

```bash
npx playwright test --ui
```

### Debug Tests

```bash
npx playwright test --debug
```

### Perform TypeScript Type Checking

```bash
npx tsc --noEmit
```

TypeScript compilation includes the Playwright configuration, API clients, response models, assertion helpers, utilities, database configuration, clients and types, fixtures, page objects, reporters, evidence types, validation and inventory implementation, and test specifications.


Validate the independent k6 TypeScript layer separately:

```bash
npm run typecheck:performance
```

This uses `performance/tsconfig.json` and does not execute k6 workloads. Both TypeScript checks should be run when validating changes spanning the two frameworks.

### VS Code Development Tasks

The repository includes reusable VS Code tasks defined in `.vscode/tasks.json` to simplify common development activities.

| Task | Purpose |
| --- | --- |
| `TypeScript: Type Check` | Executes TypeScript validation without emitting compiled files. |
| `Playwright: Show Report` | Opens the latest generated Playwright HTML report. |

These tasks can be executed through the VS Code Command Palette using `Tasks: Run Task`.

Developers can optionally configure personal keyboard shortcuts for frequently used tasks.

## API Performance Testing

The initial performance testing milestone ([#48](https://github.com/AndrewDobbinsQA/playwright-automation/issues/48)) introduces an independent API performance layer using Grafana k6 and TypeScript. The objective is to establish reproducible, measurable workloads that assess response latency, completed request volume and application correctness under sustained concurrent usage.

The initial scope deliberately focuses on read-only product catalogue endpoints. This avoids authentication overhead, shared account state and the need to create or remove test data during measurement. Functional API tests remain responsible for comprehensive contract, boundary, negative and cross-endpoint coverage.

### Performance Workload Design

| Scenario | Endpoint | Purpose | Response checks per request |
| --- | --- | --- | ---: |
| Catalogue browsing | `GET /products` | Repeated retrieval of the first page of the product catalogue | 5 |
| Product details | `GET /products/{id}` | Retrieval of individual product details and specifications across discovered product identifiers | 6 |

Both scenarios use the same initial workload model:

| Setting | Configuration |
| --- | --- |
| Executor | `constant-vus` |
| Virtual users | 10 |
| Workload duration | 60 seconds per scenario |
| Graceful stop | 5 seconds |
| Think time | 1 second following each request and its response checks |
| Requests per workload iteration | 1 |
| Execution | Independent or sequential |

The closed workload model represents ten concurrent virtual users repeatedly requesting data and pausing between interactions. The observed request rate is influenced by both think time and iteration duration; it is not a fixed arrival rate or a measurement of maximum system capacity.

#### Preparation and Workload Isolation

```mermaid
flowchart LR
    Setup["Setup: discover data and warm up endpoints"] --> Workload["Workload: 10 VUs for 60 seconds"]
    Workload --> Checks["Validate each response"]
    Checks --> Pause["1-second think time"]
    Pause --> Workload
    Workload --> Results["Evaluate workload thresholds and report metrics"]
```

- **Catalogue browsing:** Setup requests the first catalogue page, verifies HTTP 200 and logs the warm-up response duration.
- **Product details:** Setup requests the catalogue, validates and extracts unique product IDs from the first page, sorts the IDs and warms each discovered product endpoint. Invalid discovery data or unsuccessful warm-up responses fail setup.
- **Deterministic selection:** Product details use the scenario-wide iteration index modulo the number of discovered IDs to rotate through those IDs without hardcoded identifiers. This provides a repeatable selection strategy for local and single-instance CI execution.
- **Measurement:** Requests are tagged with `phase: warmup` or `phase: workload`. Response checks in the measured workload are tagged explicitly. Thresholds apply only to workload metrics; overall HTTP aggregates also include setup requests.

An independent distribution check using granular metrics during development confirmed that all nine discovered product IDs were exercised across 590 workload requests (five received 66 requests and four received 65, with no missing IDs). A temporary per-product metric tag was used for that investigation and removed afterwards. The reusable client retains normalised endpoint names, preventing a separate request name for each product ID.

#### Response Correctness Under Load

Performance results are meaningful only when the expected application behaviour is maintained. HTTP success alone does not establish response correctness.

| Catalogue browsing | Product details |
| --- | --- |
| HTTP 200 | HTTP 200 |
| Valid JSON response | Valid JSON response |
| Current page is 1 | Returned ID matches the requested product ID |
| Non-empty product catalogue | Essential product attributes |
| Essential attributes for every returned product | Category and brand contain valid IDs and names |
| — | Specifications have valid structures and matching product IDs |

Essential product attributes comprise a non-blank identifier and name and a finite, non-negative numeric price. Specification validation accepts an empty array and permits a null or string unit, whilst requiring valid identifiers, names and values for returned specifications.

The shared helpers parse responses defensively and validate runtime data through TypeScript type guards. These deliberately focused checks complement rather than duplicate the more comprehensive functional API assertions.

### Baseline Investigation and Threshold Selection

Initial exploratory execution progressed from a single virtual user completing ten requests to ten virtual users completing 100 requests, followed by repeated 60-second sustained workloads. The initial catalogue runs completed without HTTP failures, but high-percentile latency varied.

| Catalogue investigation | Workload requests | p95 (ms) | p99 (ms) |
| --- | ---: | ---: | ---: |
| Sustained workload without warm-up 1 | 590 | 37.12 | Not captured |
| Sustained workload without warm-up 2 | 580 | 35.76 | 407.04 |
| Sustained workload without warm-up 3 | 590 | 40.32 | 209.15 |
| Separate warm-up, measured workload 1 | 590 | 36.02 | 39.10 |
| Separate warm-up, measured workload 2 | 590 | 36.47 | 56.01 |

Granular request samples from the third unwarmed run revealed that its ten slowest requests completed within 33 ms of the first recorded request completion. Their durations ranged from 197.84 to 230.75 ms. Separating an initial warm-up request from the measured workload reduced the influence of startup activity on subsequent observations.

This association does not establish the root cause of the slower requests. A later catalogue run still exceeded p99 at 343.69 ms despite successful warm-up, with 586 requests, all status checks successful and no HTTP failures. The unchanged workload subsequently passed with p99 of 57.09 ms. The threshold was retained rather than relaxed solely to accommodate the unsuccessful execution.

The product details workload was baselined separately using dynamically discovered IDs:

| Product details baseline | Workload requests | Average (ms) | p95 (ms) | p99 (ms) | Maximum (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 590 | 28.10 | 37.18 | 50.43 | 62.74 |
| 2 | 590 | 28.08 | 35.15 | 43.05 | 53.68 |
| 3 | 590 | 27.93 | 34.46 | 38.37 | 45.54 |

All three product details baselines achieved 3,540 successful response checks with no HTTP failures. Subsequent verification included deterministic request-distribution analysis.

#### Performance Thresholds

The initial acceptance thresholds are informed by repeated local measurements, providing headroom for normal variation without treating functional correctness or minimum request volume as optional.

| Workload metric | Catalogue browsing | Product details |
| --- | --- | --- |
| 95th-percentile HTTP request duration | `p(95)<100` ms | `p(95)<100` ms |
| 99th-percentile HTTP request duration | `p(99)<200` ms | `p(99)<150` ms |
| HTTP request failure rate | `rate==0` | `rate==0` |
| Response check success rate | `rate==1` | `rate==1` |
| Minimum measured HTTP request count | `count>=500` | `count>=500` |

All five thresholds per scenario apply to metrics tagged `phase:workload`. The HTTP duration metric measures request sending, waiting and receiving time rather than total iteration or connection establishment time. Percentiles describe the distribution of measured response durations and expose slower responses that an average may obscure.

The minimum request count ensures that a successful execution has generated a meaningful workload. Request rate is also reported for analysis, but the count threshold is not a fixed requests-per-second target.

k6 checks record correctness outcomes; the explicit check-rate threshold makes unsuccessful checks part of the overall pass/fail decision. Threshold violations cause an unsuccessful k6 process exit (observed exit code 99). A failing latency threshold therefore results in an unsuccessful execution even when every HTTP response and correctness check succeeds.

These thresholds apply to the current workload model and provisioned test environment. They are initial regression guardrails, not agreed production service-level objectives, capacity guarantees or universal response-time requirements.

### Local Performance Execution

Ensure k6 is installed, npm dependencies are available and the privately provisioned Toolshop API is reachable. All commands below are executed from the automation repository.

```bash
k6 version
npm run typecheck:performance
npm run test:performance
```

Execute either scenario independently:

```bash
npm run test:performance:catalogue
npm run test:performance:product-details
```

The default API base URL is `http://localhost:8091`. To supply an alternative authorised test environment, set `API_BASE_URL` in the process environment:

```bash
API_BASE_URL=http://localhost:8091 npm run test:performance
```

Avoid running functional regression or other resource-intensive workloads concurrently when collecting comparable performance measurements.

To retain granular, newline-delimited JSON metric samples for further investigation:

```bash
mkdir -p performance-results

npm run test:performance:catalogue -- \
  --no-color --quiet \
  --out json=performance-results/catalogue-browsing.json

npm run test:performance:product-details -- \
  --no-color --quiet \
  --out json=performance-results/product-details.json
```

Generated performance results are excluded from version control.

#### Latest Local Performance Validation

On 16 December 2026, both baseline-informed workloads passed sequential execution on the locally provisioned macOS environment.

| Workload metric | Catalogue browsing | Product details |
| --- | ---: | ---: |
| Measured HTTP requests | 590 | 590 |
| Response checks passed | 2,950 | 3,540 |
| HTTP failures | 0 | 0 |
| Average response duration | 29.20 ms | 27.64 ms |
| p95 response duration | 37.34 ms | 34.43 ms |
| p99 response duration | 55.35 ms | 37.85 ms |
| Maximum response duration | 59.57 ms | 45.05 ms |
| Measured request rate | 9.70 req/s | 9.68 req/s |
| Thresholds satisfied | 5/5 | 5/5 |

All 1,180 measured HTTP requests and 6,490 correctness checks achieved their intended outcomes, with no interrupted iterations and an overall exit code of 0. Setup requests are excluded from this comparison.

Controlled local validation also temporarily reduced the product details p95 threshold to 1 ms. The workload completed 590 requests and 3,540 successful checks, but the observed p95 of 37.66 ms resulted in exit code 99. Restoring the intended 100 ms threshold resulted in a subsequent successful execution.

### GitHub Actions Performance Execution

The dedicated [API Performance Tests workflow](.github/workflows/performance.yml) is independent of the standard Playwright regression and BrowserStack cloud workflows. It uses manual workflow dispatch to avoid adding performance workload duration or performance variability to routine functional regression.

The workflow provisions an API-only Toolshop environment using the same pinned Sprint 5 revision as the other CI workflows. Only MariaDB, Laravel API and Nginx are started as persistent application services; frontend, browser dependencies, phpMyAdmin and test account secrets are not required.

#### Performance CI Workflow

1. Check out the automation repository and pinned Toolshop revision.
2. Configure Sprint 5 and prepare the API-only Nginx configuration.
3. Start MariaDB and Laravel API, install PHP dependencies and verify Laravel directory permissions.
4. Wait for database readiness, migrate and seed the database.
5. Start Nginx, validate its configuration and verify REST API readiness.
6. Set up Node.js, install npm dependencies and execute the independent performance TypeScript check.
7. Install the pinned Grafana k6 runtime and record execution environment metadata.
8. Execute the catalogue browsing and product details workloads sequentially as one full-suite evidence capture, retaining separate granular metrics and console logs.
9. Upload the available raw performance diagnostics, including on threshold failure.
10. Revalidate the standardised execution evidence and associated inventory, then upload the validated pair separately.
11. Collect service diagnostics if the workflow fails and tear down the provisioned Docker environment.

The pinned upstream Nginx configuration includes a server block referencing the unused phpMyAdmin service. The workflow verifies the expected server block structure, removes that block from the checked-out CI copy, retains the Laravel API configuration and validates the resulting configuration with `nginx -t`. This avoids an unnecessary application service dependency without modifying the upstream repository.

| Setting | Configuration |
| --- | --- |
| Runner | GitHub-hosted `ubuntu-latest` |
| Node.js | 24 |
| k6 | 2.4.0 |
| k6 setup action | `grafana/setup-k6-action@v1.3.0` |
| Job timeout | 30 minutes |
| Trigger | Manual workflow dispatch |
| Artifact retention | 30 days |

The CI workflow uses the evidence orchestrator to run each selected workload once. It continues after a completed threshold breach and preserves a non-zero exit code; startup failures, interruptions and invalid evidence stop further workloads rather than recording fictitious results. Native k6 console output is retained separately and replayed after each process closes. The evidence-specific machine-readable summary replaces the default native text summary; the validated workload assessment is appended to each workload log. Missing or empty granular metric output for a completed workload also fails the workflow without discarding otherwise valid evidence. Available raw diagnostic artifacts are uploaded on non-cancelled executions, failure diagnostics are collected and Docker cleanup is attempted even after unsuccessful execution.

The workflow can be executed from the repository's Actions tab by selecting **API Performance Tests → Run workflow**. The temporary feature-branch push trigger used for initial validation has been removed. Manual execution from the default branch was successfully verified on 17 December 2026.

#### CI Validation Evidence

Initial positive, controlled negative and recovery validation was completed on 16 December 2026 using temporary feature-branch push triggers.

| Validation | Commit | Catalogue browsing | Product details | Workflow | Evidence |
| --- | --- | --- | --- | --- | --- |
| Initial execution | `fa90ad3` | Passed | Passed | Passed | [49927421394](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49927421394) |
| Controlled threshold failure | `4190420` | Failed as intended | Passed | Failed as intended | [49929762506](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49929762506) |
| Recovery | `5647a32` | Passed | Passed | Passed | [49931300061](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49931300061) |
| Post-merge manual dispatch | `d61d7f4` | Passed | Passed | Passed | [49938261907](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49938261907) |

During controlled negative-path validation, the catalogue p95 threshold was temporarily reduced from 100 ms to 1 ms. The observed p95 was 16.13 ms. All 600 workload requests and 3,000 response checks succeeded, but the threshold violation produced exit code 99 and failed the execution step. Product details still ran and satisfied all five thresholds, and the overall workflow correctly failed. Artifact publication, failure diagnostics and Docker teardown completed successfully.

The baseline-informed threshold was restored before recovery validation. All three feature-branch runs uploaded a performance results artifact and completed Docker teardown. The deliberate failing value is not retained in the final test configuration.

On 17 December 2026, a manual workflow dispatch from `main` at commit `d61d7f4` passed TypeScript validation, both performance workloads and all ten thresholds. The performance results artifact was uploaded, Docker teardown succeeded and failure diagnostics were correctly skipped.

#### Latest Reviewed CI Performance Results

The post-merge manual run at commit `d61d7f4` completed both workloads successfully on 17 December 2026 ([run 49938261907](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49938261907)). The figures below exclude setup and warm-up requests.

| Workload metric | Catalogue browsing | Product details |
| --- | ---: | ---: |
| Measured HTTP requests | 600 | 600 |
| Response checks passed | 3,000 | 3,600 |
| HTTP failures | 0 | 0 |
| Average response duration | 13.88 ms | 12.96 ms |
| p95 response duration | 19.51 ms | 17.03 ms |
| p99 response duration | 33.15 ms | 26.40 ms |
| Maximum response duration | 73.24 ms | 41.63 ms |
| Measured request rate | 9.85 req/s | 9.84 req/s |
| Thresholds satisfied | 5/5 | 5/5 |

The initial successful CI run also completed 600 measured requests per scenario, with catalogue p95/p99 of 20.81/26.70 ms and product details p95/p99 of 16.53/24.15 ms. The recovery run at commit `5647a32` completed 600 measured requests per scenario, with catalogue p95/p99 of 15.09/22.71 ms and product details p95/p99 of 13.33/18.82 ms. These observations demonstrate that the thresholds were satisfied in the validated CI environment as well as locally.

#### Performance Reporting and Evidence Retention

The workflow uploads the separate `performance-results` artifact with the following configured outputs. The standardised evidence and inventory companion are revalidated and retained separately in a run- and attempt-scoped `k6-execution-evidence-<run-id>-<run-attempt>` artifact; neither is automatically published to GitHub Pages.

| File | Purpose |
| --- | --- |
| `environment.txt` | UTC execution time, run and commit identifiers, runtime versions, runner CPU/memory information and application container status |
| `catalogue-browsing.log` | Catalogue workload summary, threshold results and execution output |
| `catalogue-browsing.json` | Granular catalogue metric samples and tags |
| `product-details.log` | Product details workload summary, threshold results and execution output |
| `product-details.json` | Granular product details metric samples and tags |

To access retained evidence, open the relevant [API Performance Tests workflow run](https://github.com/AndrewDobbinsQA/playwright-automation/actions/workflows/performance.yml) and download the artifact when available. Artifacts are retained for 30 days; individual files depend on which execution steps were reached.

The evidence supports investigations into latency distributions, error rates, response check outcomes, request rates and changes between comparable executions. Normalised request names allow product details requests to be analysed together without introducing high-cardinality endpoint labels.

#### Current Scope and Limitations

- Local and CI observations are separate baselines. The differing host architecture, runner resources and active services can influence results. The cause of the observed latency differences between environments has not been established.
- Warm-up reduces the influence of initial requests but does not guarantee stable latency. Application cache behaviour and other sources of tail-latency variation have not been isolated through controlled experiments.
- The initial workloads cover first-page catalogue browsing and the product IDs discovered on that page, not the entire catalogue or a realistic mixed shopping journey.
- The workloads do not establish saturation limits, stress or spike behaviour, prolonged stability or production capacity.
- The current raw metrics and logs provide an evidence foundation for further analysis. Persistent historical reporting, Grafana dashboards and additional observability tooling remain planned enhancements.

## Cross-Browser Testing

The framework supports three desktop browser engines across six browser projects.

| Browser Engine | Standalone UI Project | Combined Project |
| --- | --- | --- |
| Chromium | `chromium` | `combined-chromium` |
| Firefox | `firefox` | `combined-firefox` |
| WebKit | `webkit` | `combined-webkit` |

Each implemented UI and combined scenario is configured to execute against all three browser engines without separate browser-specific test implementations.

Local browser compatibility may vary depending on the host operating system and Playwright version. Individual browser projects can be executed independently when required.

The GitHub Actions workflow executes the complete configured suite. API and database scenarios are executed once per suite rather than once per browser.

## BrowserStack Cloud Execution

BrowserStack integration extends the existing framework without duplicating test specifications or replacing the standard local and CI regression projects. Cloud execution is opt-in and uses a dedicated Playwright configuration and BrowserStack SDK configuration.

### Execution Architecture

```mermaid
flowchart LR
    R[Developer workstation or GitHub Actions runner] --> S[BrowserStack Node SDK]
    S --> B[BrowserStack Automate remote browser]
    B --> L[BrowserStack Local tunnel]
    L --> F[Toolshop frontend :4200]
    L --> A[Toolshop REST API :8091]
    R -->|Runner-side API fixtures| A
    R -->|Runner-side database fixture| D
    F -->|Browser API requests| A
    A --> D[(MariaDB)]
```

The Toolshop application runs in Docker on the execution host. BrowserStack Local enables the remote browser to access the frontend and its API without requiring a publicly deployed application.

Standalone REST API and database tests remain runner-side and are excluded from the dedicated BrowserStack test discovery configuration. Combined tests reuse the existing API fixtures to provision test data, retrieve baseline state, execute browser interactions remotely, independently verify persisted changes through the REST API and remove temporary customer accounts. The enhanced profile persistence scenario also queries MariaDB directly from the execution host. Runner-side API requests and database queries do not need to traverse the BrowserStack Local tunnel.

### Remote Browser Matrix

The active cloud configuration contains three Windows 11 projects:

| Remote platform | Project | Workstation UI | Workstation combined | CI UI | CI combined |
| --- | --- | --- | --- | --- | --- |
| Chrome / Windows 11 | `browserstack-chrome-windows` | Passed | Passed | Passed | Passed |
| Edge / Windows 11 | `browserstack-edge-windows` | Passed | Passed | Not yet tested | Not yet tested |
| Playwright Firefox / Windows 11 | `browserstack-firefox-windows` | Passed | Passed | Not yet tested | Not yet tested |

Results refer to the selected homepage and customer profile persistence scenarios validated during integration, before direct database assertions were added, not the full regression suite. The database-enabled profile persistence scenario subsequently passed on remote Chrome in CI ([run 49342254006](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49342254006)). Chrome and Edge request the latest available browser version. Remote WebKit on macOS Tahoe was investigated but is excluded from the active matrix pending resolution of rendering failures.

### BrowserStack Configuration

| File | Responsibility |
| --- | --- |
| [`browserstack.yml`](browserstack.yml) | Remote platforms, project and build naming, Local connectivity and diagnostic options |
| [`playwright.browserstack.config.ts`](playwright.browserstack.config.ts) | UI and combined test discovery, shared browser settings, execution controls and separate report output |
| [`.github/workflows/browserstack.yml`](.github/workflows/browserstack.yml) | Manually initiated CI execution, environment provisioning, secret injection and teardown |

The integration uses BrowserStack Node SDK 1.81.7 and Playwright 1.65.1. Dependencies are installed through the committed lockfile using `npm ci`. The cloud configuration uses one worker, zero retries and one parallel session per platform. Explicit project and scenario selection limits consumption of Automate minutes.

Configure `BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY` in the ignored local `.env` file or as repository secrets for CI. A BrowserStack account with available Automate execution capacity is required. Standard local and regression CI execution do not require BrowserStack credentials.

### Local Cloud Execution

Start the local Toolshop environment and confirm frontend and API readiness as described in [Test Environment](#test-environment). Run the following commands from the automation repository root.

Execute the homepage smoke test on remote Chrome:

```bash
(
  export NODE_OPTIONS="--require=dotenv/config"
  npx --no-install browserstack-node-sdk playwright test \
    --config=playwright.browserstack.config.ts \
    --project=browserstack-chrome-windows \
    tests/ui/homepage.spec.ts \
    --grep="homepage loads successfully" \
    --workers=1 \
    --retries=0
)
```

Execute the combined customer profile persistence scenario:

```bash
(
  export NODE_OPTIONS="--require=dotenv/config"
  npx --no-install browserstack-node-sdk playwright test \
    --config=playwright.browserstack.config.ts \
    --project=browserstack-chrome-windows \
    tests/combined/customer/profile.spec.ts \
    --grep="should persist customer profile changes made through the UI" \
    --workers=1 \
    --retries=0
)
```

The combined scenario requires valid administrator credentials for temporary customer management and database credentials for direct persistence validation. Substitute the Edge or Firefox project name from the matrix to execute the same scenario on another validated remote platform. Avoid unfiltered cloud runs unless their scope and resource consumption are intentional.

### GitHub Actions Cloud Execution

The dedicated **BrowserStack Tests** workflow uses `workflow_dispatch` rather than automatic push or pull request triggers. It is independent of the existing **Playwright Tests** regression workflow.

Configure the existing test account secrets and the two BrowserStack secrets under **Settings → Secrets and variables → Actions**. Once the workflow is available on the default branch, navigate to **Actions → BrowserStack Tests → Run workflow**, select the branch, browser and scenario, and initiate execution.

| Input | Available selections |
| --- | --- |
| Browser | `chrome` (default), `edge`, `firefox` |
| Scenario | `homepage` (default), `customer-profile-persistence`, `customer-profile-integrity` |

The workflow provisions the pinned Toolshop revision on Ubuntu, migrates and seeds the database, checks application readiness, installs dependencies, performs TypeScript validation, runs the independent framework regression suite and executes the selected remote test. It uses a shared concurrency group to prevent simultaneous execution of this workflow and a 60-minute job timeout. The BrowserStack build identifier includes the GitHub Actions run ID for cross-platform traceability.

Playwright grep includes capability tags after the test title. The scenario selector permits trailing tags while retaining its title-end boundary; three independent list-only discovery regressions verify the exact selected identity for every supported scenario without consuming BrowserStack sessions.

For either customer profile selection, the workflow now obtains database connection settings from the MariaDB container, masks the password and verifies authenticated runner-side connectivity using `SELECT 1`. Both additional steps are conditional; the homepage scenario skips them. Authenticated database connectivity has been verified for both profile selections in safeguard-enabled CI. The integrity selection exercises defect #24 and validates expected-failure handling through the SDK.

The following historical results were observed during integration using temporary feature-branch push triggers, which have since been removed:

| Metric | Homepage | Customer profile persistence |
| --- | --- | --- |
| GitHub Actions result | Passed | Passed |
| BrowserStack quality gate | Passed | Passed |
| Tests passed | 1/1 | 1/1 |
| Playwright execution | 11.2s | 14.9s |
| Individual test duration | 3.0s | 5.8s |
| GitHub Actions run ID | `47689477523` | `47694759487` |
| HTML report artifact | Published | Intentionally withheld |

These are observed execution timings, not performance benchmarks.

**Post-merge manual dispatch validation (10 December 2026):**

| Metric | Customer profile persistence |
| --- | --- |
| Branch | `main` |
| Remote browser | Chrome on Windows 11 |
| GitHub Actions result | Passed |
| BrowserStack quality gate | Passed |
| Tests passed | 1/1 |
| Overall CI job duration | 5m 35s |
| BrowserStack test step duration | 32s |
| Playwright execution | 15.0s |
| Individual test duration | 6.2s |
| GitHub Actions run | [48540204466](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/48540204466) |
| HTML report artifact | Intentionally withheld |

The same customer profile persistence scenario also passed when initiated from a local MacBook against the locally hosted Docker environment using BrowserStack Chrome on Windows 11. This validates both execution paths for the selected scenario without implying full cloud regression coverage.

**Enhanced database scenario validation (14 December 2026):** Remote Chrome CI passed the database-enabled customer profile persistence scenario ([run 49342254006](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49342254006)) and the homepage scenario ([run 49344241399](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49344241399)). These runs predate the safeguard changes.

**Expected-failure safeguard validation (14 December 2026):** All three selected scenarios achieved their intended workflow outcomes on remote Chrome on Windows 11 using feature commit `9b3a410`.

| Scenario | Native Playwright outcome | BrowserStack session | Workflow | Evidence |
| --- | --- | --- | --- | --- |
| Homepage | Conventional pass | Passed | Passed | [49387859155](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49387859155) |
| Customer profile persistence | Conventional pass | Passed | Passed | [49389760913](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49389760913) |
| Customer profile integrity | Accepted expected failure (#24) | Failed | Passed | [49391506444](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49391506444) |

All three runs passed the ten framework regression tests and completed process termination checks and Docker cleanup. Database connectivity was verified for both profile scenarios and skipped for the homepage.

**Controlled negative-path validation:** A temporary branch at commit `f69a6b6` deliberately threw a fixture teardown error after the temporary customer deletion assertion returned HTTP 204. The integrity scenario recorded two errors; the safeguard reported one violation despite the native summary reporting `1 passed`. The SDK invocation returned exit code `1`, and GitHub Actions correctly failed the execution step whilst process termination and Docker cleanup succeeded. All ten framework regression tests passed before remote execution. See [run 49395035550](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49395035550). Both temporary branches were deleted without merging the deliberate error.

### Reporting and Resource Management

Cloud runs produce a separate Playwright HTML report in `playwright-report-browserstack/` and test results in `test-results-browserstack/`, leaving standard regression output independent.

```bash
npx playwright show-report playwright-report-browserstack
```

BrowserStack provides session status, execution timelines and configured video, network and console diagnostics where available. The SDK manages remote session and Local lifecycle. CI additionally checks for matching BrowserStack processes after execution and attempts explicit termination if necessary, failing the job if such intervention is required. Docker cleanup runs even after a test failure and removes the application containers, Compose network and associated volumes.

The corrected Linux process check completed without warnings during combined CI execution. It matches command lines containing the configured `BrowserStackLocal` or `binary-linuxstatic-x64` executable names; it does not independently establish that every possible Local executable name is covered. SDK shutdown and historical dashboard Local indicators should not be treated as equivalent evidence.

CI retains a separately validated standardised execution evidence and inventory pair for each supported browser/scenario selection, including unsuccessful executions when valid evidence exists. The SDK-generated temporary configuration is excluded from framework Git status. CI publishes the cloud HTML report only for the homepage scenario, with 30-day retention. Combined reports may contain dynamically generated customer credentials and are deliberately withheld from artifact publication. Raw logs, videos, reports and screenshots should be reviewed and sanitised before external sharing. GitHub secret masking does not guarantee removal of dynamically generated credentials or all sensitive diagnostic data.

### Apple Silicon Compatibility

During integration on an Apple Silicon Mac, the SDK encountered an incompatible cached x86_64 BrowserStack Local executable, resulting in a process spawn error (`-86`). The native SDK CLI was already ARM64-compatible.

The issue was resolved by obtaining the native ARM64 Local binary from the [BrowserStack Local downloads page](https://www.browserstack.com/docs/local-testing/releases-and-downloads), verifying its architecture and signature, backing up the incompatible cached executable and replacing it with the verified native binary. Subsequent remote execution succeeded without installing Rosetta or downgrading Playwright.

On macOS, inspect the cached binary if similar errors occur:

```bash
uname -m
file "$HOME/.browserstack/BrowserStackLocal"
codesign --verify --verbose "$HOME/.browserstack/BrowserStackLocal"
```

This is an observed environment-specific workaround, not a general installation requirement. Confirm the actual cache path and binary architecture before making changes. SDK error output exposed an access key during the initial investigation; the key was regenerated and local credentials updated. Never share unreviewed SDK logs.

### Known Limitations

| Observation | Current handling |
| --- | --- |
| Remote catalogue and search requests using the HTTP `QUERY` method | Local browser and direct API requests succeeded, but captured remote server logs showed preflight requests without the corresponding actual `QUERY` requests. Support request submitted; root cause unconfirmed. Product search-dependent cloud scenarios are not included in the manual workflow. |
| Remote WebKit on macOS Tahoe | Document navigation succeeded, but frontend resource connection failures left the Angular application root empty. Equivalent local WebKit diagnostics passed. Support request submitted; WebKit excluded from the active cloud matrix. |
| Expected-failure reporting | In an observed known-defect scenario (#24), Playwright counted the expected failure as passed whilst BrowserStack marked the remote session failed. Safeguard-enabled CI confirmed that an accepted expected failure can produce a successful workflow despite a failed remote session. A controlled additional teardown error verified that safeguard violations propagate through the SDK as exit code 1. The remote session classification remains unchanged. |
| Diagnostic availability | Network logs, console logs and video coverage have varied between sessions despite diagnostic options being enabled. |
| Linux process verification | The command-line check avoids Linux process-name truncation, but coverage of the actual Local executable name has not been independently established. |
| SDK warnings | Non-blocking accessibility and SDK shutdown metadata warnings have been observed. |
| Upstream dependency warnings | `boolean@3.2.0` and `node-domexception@1.0.0` remain deprecated transitive dependencies of the BrowserStack SDK. Both have been reviewed and retained to preserve upstream compatibility. |

The outstanding support investigations do not prevent execution of the validated homepage and customer profile persistence scenarios. The standard local and CI browser projects remain independent of the cloud configuration.

## Current Test Coverage

### UI – Homepage

| Scenario | Validation |
| --- | --- |
| Homepage loads successfully | Expected URL and application branding are displayed. |

### UI – Authentication

| Scenario | Validation |
| --- | --- |
| Login with invalid credentials | Login is rejected and the expected error message is displayed. |
| Login with empty required fields | Required field validation messages are displayed. |
| Login with valid credentials | The user is redirected to the account page and the expected heading is displayed. |

### UI – Product Search

| Scenario | Validation |
| --- | --- |
| Search for products using a matching search term (`pliers`) | Four expected products are returned and the search confirmation and result count are correct. |
| Search for products using a partial search term (`ham`) | Seven expected products are returned, validating partial search functionality. |
| Search for a single matching product (`sledgehammer`) | The expected product is returned and the singular result count message is displayed. |
| Search for a nonexistent product | Zero products are returned and the expected no-results message is displayed. |

All product search scenarios also validate the search confirmation, result count and clearing of the search input following submission.

### UI – Category Filtering

| Scenario | Validation |
| --- | --- |
| Filter products by the Pliers category | The category checkbox is selected and the five expected products are returned. |
| Filter products by the Hammer category | The category checkbox is selected and the seven expected products are returned. |

Successful search and category filtering scenarios validate both the number of returned products and the exact collection of product names, independently of their displayed order.

Expected product data is based on the seeded dataset provided by the pinned Toolshop application revision.

### REST API – Product Catalogue

| Endpoint / functional area | Spec file | Scenarios | Validation |
| --- | --- | ---: | --- |
| GET /products – Catalogue | `catalogue.spec.ts` | 7 | Response structure, pagination boundaries and unique product IDs across pages |
| GET /products – Category and brand filtering | `filtering.spec.ts` | 6 | Expected products, filter relationships and nonexistent identifiers |
| GET /products – Price filtering | `price-filtering.spec.ts` | 6 | Inclusive boundaries, complete paginated results and invalid ranges |
| GET /products – Rental filtering | `rental-filtering.spec.ts` | 6 | Rental flags, expected products and category interactions |
| GET /products – Combined filtering | `combined-filtering.spec.ts` | 3 | Category, brand and price filter intersections, including empty results |
| GET /products – Sorting | `sorting.spec.ts` | 4 | Ascending and descending name and price ordering across the complete catalogue |
| GET /products/{productId} | `details.spec.ts` | 3 | Catalogue consistency, specifications and HTTP 404 for invalid identifiers |
| GET /products/{productId}/related | `related.spec.ts` | 4 | Category relationships, source exclusion, uniqueness and invalid identifiers (two expected failures) |
| GET /products/search | `search.spec.ts` | 14 | Exact and partial matches, case, whitespace, empty results, pagination and completeness across standard and rental catalogues |
| **Total** | | **53** | |

The product catalogue API suite validates status codes, JSON content types, response structures and expected seeded product data as appropriate to each scenario.

### REST API – Authentication

| Endpoint / functional area | Spec file | Scenarios | Validation |
| --- | --- | ---: | --- |
| POST /users/login – Login | `login.spec.ts` | 12 | Customer and administrator authentication, token responses, invalid credentials, missing and empty required attributes, and malformed email input |
| POST /users/login – Account lockout | `account-lockout.spec.ts` | 3 | Failed login attempt counters, account locking and successful login reset behaviour |
| GET /users/me – User profile | `profile.spec.ts` | 5 | Customer and administrator profile structures, role-dependent attributes, sensitive attribute exclusion and invalid token rejection |
| GET /users/refresh – Token refresh | `refresh.spec.ts` | 5 | Token rotation, original token invalidation, repeated refresh rejection and missing, malformed and tampered token handling (three expected failures) |
| GET /users/logout – Logout | `logout.spec.ts` | 6 | Successful logout, token invalidation, subsequent profile and refresh rejection, repeated logout and invalid token handling |
| **Total** | | **31** | |

Authentication API scenarios validate HTTP status codes, JSON content types, token response structures, role-dependent profile attributes, account state transitions and authentication lifecycle behaviour.

#### Account Lockout Validation

Account lockout tests use independently provisioned temporary customer accounts.

The scenarios validate:

- Failed login attempt counters increasing following unsuccessful authentication.
- Customer account locking after three failed login attempts.
- HTTP 423 rejection of valid credentials when the account is locked.
- Resetting the failed login attempt counter following successful authentication before the lockout threshold is reached.
- Subsequent failed login attempts starting from the reset counter.

Account state is verified through administrator-authorised user retrieval requests rather than direct database access.

#### Authentication Token Lifecycle

Token lifecycle scenarios validate:

- Successful authentication returning a structurally valid JWT.
- Authenticated profile access using a valid token.
- Token refresh returning a distinct authentication token.
- Continued profile access using the refreshed token.
- Rejection of the original token following successful refresh.
- Successful logout invalidating the supplied token.
- Rejection of subsequent profile, refresh and logout requests using an invalidated token.
- Rejection of missing, malformed and tampered authentication tokens.
- Preservation of the original legitimate token following unsuccessful requests using a tampered token.

JWT assertions validate token structure and observed application behaviour. They do not independently perform cryptographic signature verification.

#### Supporting API Operations

Customer registration, administrator-authorised user retrieval and customer deletion support test data management and account state validation.

These operations are not currently counted as independently implemented registration or general user management regression coverage.

Natural token expiry, expired token refresh eligibility, password management and Time-based One-Time Password (TOTP) authentication are outside the current automated authentication coverage.

### Combined UI, API and Database

| Scenario | Spec file | Validation |
| --- | --- | --- |
| Authenticate an API-provisioned customer through the UI | `customer/account.spec.ts` | Successful login, account identity and profile values compared with API registration data |
| Validate product details against the REST API and database | `products/details.spec.ts` | Browser details compared with API data; relational SQL verifies persisted attributes, computed flags, image metadata and specifications |
| Persist customer profile changes made through the UI | `customer/profile.spec.ts` | Modified phone number and city independently verified through the API and database |
| Preserve unmodified customer attributes following a UI profile update | `customer/profile.spec.ts` | Intended changes and unchanged attributes verified against API and database baselines, including house number preservation (expected failure #24) |
| **Total** | | **4 scenarios** |

#### Profile Form Synchronisation

During implementation, intermittent failures occurred when the profile form was edited before its asynchronous data population completed. Playwright traces showed the phone field being filled before the existing profile data arrived, followed by the original phone number appearing in the form and outgoing update payload.

Inspection of the Angular profile component identified asynchronous profile retrieval followed by `profileForm.patchValue(profile)`. URL and heading assertions alone did not establish that the form was ready for interaction.

Condition-based assertions against the original API-derived profile values establish form readiness before editing, rather than relying on fixed delays. Following this change, ten consecutive Chromium executions of the profile persistence scenario passed with one worker and tracing disabled.

### Database – Product Catalogue Integrity

| Scenario | Validation |
| --- | --- |
| Product catalogue contains products | Product count is greater than zero. |
| Product names are valid | No empty or space-only names, or names exceeding 120 characters. |
| Product descriptions respect maximum length | No descriptions exceeding 1,250 characters; null descriptions are permitted. |
| Product boolean flags contain valid values | Rental and location offer flags contain only 0 or 1. |
| Products have an assigned image | No products have a null image identifier. |
| **Total** | **5 scenarios** |

The checks were informed by schema inspection, seeded data exploration and Laravel product validation rules. Image assignment and nonblank names are catalogue expectations informed by creation requirements, not universal guarantees across every update path. Existing foreign key constraints are not duplicated as standalone checks. The suite does not establish comprehensive database integrity or validate database writes.

### Coverage Summary

| Metric | Current Coverage |
| --- | ---: |
| UI test scenarios | 10 |
| Product catalogue API scenarios | 53 |
| Authentication API scenarios | 31 |
| Total API test scenarios | 84 |
| Combined scenarios | 4 |
| Combined scenarios incorporating database validation | 3 |
| Database validation scenarios | 5 |
| Total distinct functional test scenarios | 103 |
| Browser engines | 3 |
| UI test executions | 30 |
| API test executions | 84 |
| Combined test executions | 12 |
| Database test executions | 5 |
| Total configured test executions | 131 |

The configured application execution count excludes retries, the independent framework regression suite and its child probes, and the two independent k6 performance workloads. Five API scenarios and one combined scenario represent documented expected failures. The combined expected failure executes once per browser, giving eight expected failures across the complete configured suite.

### Latest Local Regression

On 16 December 2026, following implementation of the initial API performance layer, the Chromium, WebKit, API, database and combined regression projects completed 117 test executions in 14.6 seconds using five workers.

| Coverage | Test Executions |
| --- | ---: |
| Chromium UI | 10 |
| WebKit UI | 10 |
| Product catalogue API | 53 |
| Authentication API | 31 |
| Database | 5 |
| Chromium combined | 4 |
| WebKit combined | 4 |
| **Total** | **117** |

The results comprise 110 conventional passes and seven documented expected failures associated with #12, #19 and #24, with zero reported unexpected failures or skipped tests. The safeguard reporter was active, reported no violations and the process exited with code 0. Separately, all ten framework regression scenarios passed in 6.2 seconds with exit code 0. Both the Playwright and k6 TypeScript checks also passed. Firefox remains excluded locally due to host compatibility; safeguard-enabled Firefox execution has been validated in standard CI.

### Latest CI Regression

The latest reviewed application regression was completed for the expected-failure safeguard enhancement on 14 December 2026 at commit `9b3a410`. All 131 configured executions achieved their expected outcomes across eight projects in 1.1 minutes using one worker. TypeScript validation passed, all ten independent framework regression scenarios passed in 9.5 seconds, and the safeguard reported no violations.

[View GitHub Actions regression run](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49385797959).

The earlier combined database enhancement regression remains available as [run 49339246981](https://github.com/AndrewDobbinsQA/playwright-automation/actions/runs/49339246981).

| Coverage | Test Executions |
| --- | ---: |
| Chromium UI | 10 |
| Firefox UI | 10 |
| WebKit UI | 10 |
| Product catalogue API | 53 |
| Authentication API | 31 |
| Chromium combined UI/API/database suite | 4 |
| Firefox combined UI/API/database suite | 4 |
| WebKit combined UI/API/database suite | 4 |
| Database | 5 |
| **Total** | **131** |

The results comprise:

- 123 conventional passes.
- 8 documented expected failures associated with #12, #19 and #24.
- 0 unexpected failures.
- 0 flaky tests.
- 0 skipped tests.

All five standalone database integrity tests passed, confirming successful integration of the MariaDB testing layer within the containerised CI environment.

Database connection settings were retrieved from the MariaDB container and authenticated connectivity was verified before test execution.

All four combined scenarios achieved their expected outcomes across Chromium, Firefox and WebKit, including the three scenarios with direct database validation.

The Playwright HTML report was published. The reviewed execution logs confirm the expected failure outcomes and continued reproduction of the documented defects.

The customer profile preservation scenarios continue to track the known house number data loss defect (#24) across all three browser engines.

The successful regression demonstrates that standalone and combined database validation achieved their expected outcomes across the configured application suite.

## Continuous Integration

The standard regression workflow is independent of the dedicated, manually initiated [BrowserStack cloud workflow](#github-actions-cloud-execution) and [API performance workflow](#github-actions-performance-execution).

The framework uses GitHub Actions to automatically execute the standard functional test suite on pushes to `main` and pull requests targeting `main`.

The CI workflow provisions a dedicated application environment rather than relying on the publicly hosted Toolshop application.

The complete workflow configuration is available in [playwright.yml](.github/workflows/playwright.yml).

### CI Workflow

1. Check out the automation repository.
2. Check out the pinned Toolshop application revision.
3. Configure the Sprint 5 application environment.
4. Start the MariaDB database and Laravel API containers.
5. Install PHP dependencies.
6. Configure and validate Laravel directory permissions.
7. Wait for database readiness.
8. Execute database migrations and seed test data.
9. Obtain database connection settings from the MariaDB container, mask the password and export settings through `GITHUB_ENV`.
10. Start the phpMyAdmin, frontend and web server containers.
11. Validate frontend and API readiness.
12. Configure Node.js and install automation dependencies.
13. Perform TypeScript type checking.
14. Execute the independent framework regression suite using `npm run test:framework`.
15. Verify authenticated MariaDB connectivity from the runner using `SELECT 1`.
16. Install Playwright browsers and system dependencies.
17. Execute the standalone UI, API, combined and database test projects with standardised full-suite evidence capture.
18. Upload the Playwright HTML report.
19. Revalidate the captured evidence and associated inventory, then upload the validated pair as a separate run-scoped artifact.

### CI Configuration

| Setting | Configuration |
| --- | --- |
| Runner | Ubuntu |
| Node.js version | 24 |
| Node.js type definitions | 24.x (aligned with runtime) |
| Browser engines | Chromium, Firefox and WebKit |
| API project | `api` (browser-independent) |
| Database project | `database` (browser-independent) |
| Test workers | 1 |
| Failed test retries | 2 |
| Job timeout | 60 minutes |
| Report retention | 30 days |

### Application Provisioning

The Toolshop application is provisioned from a pinned upstream revision for each CI workflow execution.

The database is migrated and seeded before the automated tests are executed, providing a consistent initial application state.

The workflow includes readiness checks for the frontend and REST API. It also verifies authenticated runner-side database connectivity before test execution, using the same connection settings as the database suite. This connectivity check and all five database validation scenarios have been successfully verified in GitHub Actions.

If application provisioning fails, diagnostic information is collected to support investigation.

Using a dedicated, seeded application environment reduces external dependencies and improves test execution repeatability.

Authentication fixtures used by API and combined scenarios provision and remove temporary customer accounts within this dedicated application environment.

### GitHub Actions Secrets

The workflow uses the following repository secrets to supply authentication credentials:

| Secret | Purpose |
| --- | --- |
| `TEST_USER_EMAIL` | Email address of a valid test customer |
| `TEST_USER_PASSWORD` | Password of the test customer |
| `TEST_ADMIN_EMAIL` | Email address of a valid test administrator |
| `TEST_ADMIN_PASSWORD` | Password of the test administrator |

These secrets are passed to the test execution environment without exposing credentials in the workflow configuration.

Database credentials do not require additional repository secrets for the pinned Toolshop environment: the standard workflow obtains `MYSQL_DATABASE`, `MYSQL_USER` and `MYSQL_PASSWORD` from the running MariaDB container. The BrowserStack workflow now obtains the same settings conditionally for both customer profile scenarios; no additional repository secrets are required.

Anyone configuring CI in their own copy of the repository should create the corresponding secrets under **Settings → Secrets and variables → Actions**.

## Reporting and Failure Diagnostics

BrowserStack execution uses separate output directories and selective artifact publication, as described in [Reporting and Resource Management](#reporting-and-resource-management).

The independent k6 workflow retains its console summaries, granular JSON metrics and environment metadata in a separate artifact. See [Performance Reporting and Evidence Retention](#performance-reporting-and-evidence-retention). These results are not part of the Playwright HTML report.

### HTML Reports

Playwright generates an HTML report containing test execution results.

To open the latest local report:

```bash
npx playwright show-report
```

CI reports are uploaded as workflow artifacts and retained for 30 days.

To access a CI report:

1. Navigate to the repository's Actions tab.
2. Select the relevant Playwright Tests workflow execution.
3. Download the `playwright-report` artifact.
4. Extract the downloaded archive.
5. Open the extracted report using Playwright's report viewer.

### Structured Test Steps

Stateful authentication and combined scenarios use descriptive `test.step()` blocks to separate meaningful stages of test execution.

These include:

- Authentication token validity checks.
- Failed login attempt and account state validation.
- Token refresh and rotation.
- Token invalidation and subsequent request rejection.
- JWT signature tampering and original token verification.
- API-driven test prerequisites, browser interactions and independent API and database verification of application state.

Structured steps improve report readability and help identify the stage at which an unexpected application response occurs.

Fixture setup and teardown are also visible within the Playwright HTML report, supporting investigation of authentication prerequisites and temporary customer cleanup.

### Trace Collection

Playwright is configured to collect a trace on the first retry of a failed test.

Traces support failure investigation through information including:

- Test execution timelines
- Browser interactions
- DOM snapshots
- Network activity
- Console output

Retries are enabled in CI. Local execution uses zero retries by default.

To collect traces explicitly during local investigation:

```bash
npx playwright test tests/combined/customer/profile.spec.ts --project=combined-chromium --trace on
```

Trace Viewer can be opened from the HTML report or using `npx playwright show-trace` with the relevant trace archive. Traces may contain credentials, authentication tokens and other sensitive test data; review them before sharing.

### Expected Failures and Defect Traceability

Known application defects are tracked through GitHub Issues and represented by conditional Playwright `test.fail()` annotations where automated regression coverage has been implemented.

| Issue | Functional Area | Expected Failures |
| --- | --- | ---: |
| [#12](https://github.com/AndrewDobbinsQA/playwright-automation/issues/12) | Related product retrieval using invalid identifiers | 2 |
| [#19](https://github.com/AndrewDobbinsQA/playwright-automation/issues/19) | Token refresh using invalid authentication tokens | 3 |
| [#24](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24) | House number preservation following UI profile update | 1 per browser |
| **Total configured executions** | | **8** |

#### Related Product Retrieval – #12

The related products endpoint currently returns HTTP 500 instead of the documented HTTP 404 for nonexistent and malformed product identifiers.

The two negative regression scenarios retain assertions for the documented HTTP 404 response and error body.

Before invoking the conditional expected-failure helper, they verify the JSON content type and, for HTTP 500, the known error message.

#### Invalid Token Refresh – #19

The token refresh endpoint currently returns HTTP 500 for missing, malformed and tampered authentication tokens rather than an appropriate client error response.

Three dedicated regression scenarios retain assertions for the expected client error statuses.

The regression coverage distinguishes between two known exception signatures:

| Scenario | Exception | Message |
| --- | --- | --- |
| Missing or malformed token | `Tymon\JWTAuth\Exceptions\JWTException` | `Token could not be parsed from the request.` |
| Tampered token | `Tymon\JWTAuth\Exceptions\TokenInvalidException` | `Token Signature could not be verified.` |

The JSON content type and applicable exception signature are validated before applying the conditional expected failure annotation.

The tampered token scenario also verifies that the original legitimate authentication token remains valid following the unsuccessful refresh request, before applying the expected failure annotation.

When an appropriate client error response is returned, additional assertions validate the response message and the absence of internal exception details and authentication tokens.

#### Customer Profile House Number Preservation – #24

Independent API retrieval and direct SQL queries confirm that updating a customer profile through the UI changes the previously populated house number from `"10"` to `null` despite a successful UI update. The database evidence confirms persisted data loss rather than merely a response representation issue.

Source inspection identified that the Angular profile form omits `house_number`, submits a PUT update, and the Laravel address extraction logic assigns `null` to omitted address fields. This is the source-supported explanation; the outgoing PUT payload was not independently captured during this investigation.

The regression verifies intended phone and city changes and other unchanged attributes before applying the conditional expected failure annotation only when both API and database house numbers are null. The final database assertion retains the original house number expectation. A JSON attachment named `house-number-persistence-evidence` records before/after values from both layers.

The safeguard-enabled regression accepted the intended assertion failures locally across Chromium and WebKit and in standard CI across all three browser engines, without additional reported errors or safeguard violations.

#### Expected Failure Strategy

Conditional expected failure annotations link directly to the associated GitHub defect within the Playwright HTML report.

This approach keeps known failures visible without blocking unrelated regression coverage.

Unexpected statuses, mismatched defect signatures or failures occurring before the annotation are not treated as the known defect.

If the application starts returning the correct response or preserving the expected state, the conditional annotation is not applied and the test can pass normally. The annotation should then be reviewed and removed as part of defect resolution.

Expected failures are included in Playwright's successful outcome count and should not be interpreted as conventional passes.

#### Native Expected-Failure Limitations

Playwright's native `test.fail()` annotation applies to the entire test outcome rather than an individual assertion. A controlled probe demonstrated that an intended assertion failure followed by an unrelated fixture teardown error could still be reported as passed. Applying the annotation immediately before the intended assertion reduces the risk but does not protect against subsequent teardown errors.

#### Expected-Failure Safeguard Architecture

| Component | Responsibility |
| --- | --- |
| [`helpers/expected-failure.ts`](helpers/expected-failure.ts) | Conditionally annotates the test and records the intended assertion error signature |
| [`reporters/expected-failure.reporter.ts`](reporters/expected-failure.reporter.ts) | Validates annotated outcomes and enforces an unsuccessful overall result when violations are detected |
| [`tests/framework/expected-failure.spec.ts`](tests/framework/expected-failure.spec.ts) | Independently validates safeguard behaviour through child Playwright processes |
| [`tests/framework/probes/expected-failure.probe.ts`](tests/framework/probes/expected-failure.probe.ts) | Provides controlled positive and negative execution scenarios |

All three documented defects use the shared `expectKnownFailure()` helper rather than direct native annotations in application specifications.

```typescript
await expectKnownFailure(
  response.status() === 500,
  'https://github.com/AndrewDobbinsQA/playwright-automation/issues/12',
  () => {
    expect(response.status(), 'HTTP status code').toBe(404);
  },
);
```

The application-specific defect signature and other response attributes are checked separately before invoking the helper. The callback must contain a single hard assertion representing the intended defect, not unrelated assertions, application interactions or fixture management.

For each annotated execution, the reporter requires a failed execution status, exactly one recorded signature referencing the same issue, exactly one reported error and matching error message and stack. Missing, ambiguous, invalid or mismatched signatures, unexpected passes and additional reported errors invalidate the expected failure. Violations persist across retries even if a later attempt achieves its expected outcome.

The reporter emits `[Expected Failure Safeguard] Reporter active.` at startup, reports violations explicitly and overrides an otherwise successful overall Playwright result when violations occur.

#### Independent Framework Regression Testing

| Controlled probe | Expected child process exit code |
| --- | ---: |
| Identified expected failure | 0 |
| Expected failure with additional fixture teardown error | 1 |
| Unrelated exception within the callback | 1 |
| Unprotected native expected failure | 1 |
| Unexpected pass | 1 |
| Resolved application defect | 0 |
| Ordinary successful test | 0 |
| Safeguard violation followed by an accepted retry | 1 |
| Mismatched expected-failure signature | 1 |
| Unrelated assertion before the expected failure | 1 |

Each parent regression scenario launches a child Playwright process and checks its exit code and diagnostic output, including reporter activation. Deliberately unsuccessful child executions are successful framework regression outcomes when their results match expectations.

```bash
npm run test:framework
```

The suite is independent of Toolshop and browser installation. Both CI workflows run it before application tests. Its ten scenarios and child probes are excluded from application coverage totals. Local validation completed all ten scenarios in 6.4 seconds with exit code 0.

#### Reporting and Implementation Limitations

Native Playwright reporters may still classify an annotated failure as accepted even when the safeguard detects a violation. Individual console crosses represent failed assertions, while the native aggregate may count expected failures as passed. Review safeguard diagnostics and the process exit status alongside native reports. Avoid overriding the configured reporters with `--reporter` when safeguard enforcement is required.

The safeguard relies on errors exposed by Playwright and the assertion error's `matcherResult` structure, which is not a documented public compatibility contract. Independent framework regression tests provide a check against incompatible dependency changes. The implementation cannot detect errors that Playwright does not expose and relies on the author correctly identifying the defect and limiting the callback to its intended assertion.

Reporter-detected violations do not independently initiate retries when the native outcome is considered successful. The reporter is registered in both standard and BrowserStack configurations. Runtime compatibility and safeguard-induced exit code 1 propagation have been verified through the BrowserStack SDK on remote Chrome in CI. BrowserStack session status and native Playwright classification may still differ from the safeguard-enforced overall execution status. This controlled validation does not establish equivalent SDK behaviour across every browser or future SDK version.

### Application Diagnostics

If the Toolshop application fails its readiness checks during CI provisioning, the workflow collects diagnostic information including:

- Frontend and API HTTP response codes
- Nginx container logs
- Angular container logs
- Laravel container logs
- Laravel application logs
- Docker Compose service status

These diagnostics help distinguish application provisioning failures from automated test failures and reduce the effort required to investigate unsuccessful workflow executions.

## Exploratory Testing and Defect Management

Exploratory testing using Swagger UI, browser interactions, network inspection and command-line HTTP requests informed the automated coverage.

Product catalogue and authentication API exploration established observed application behaviour, identified negative and boundary scenarios, and informed the design of reusable clients, response models, assertions and test data management.

Findings are tracked separately from framework implementation, with documented evidence, impact, acceptance criteria and severity for bugs.

| Issue | Finding | Classification |
| --- | --- | --- |
| [#12](https://github.com/AndrewDobbinsQA/playwright-automation/issues/12) | Related products returns HTTP 500 for invalid identifiers | Bug – Medium |
| [#13](https://github.com/AndrewDobbinsQA/playwright-automation/issues/13) | Invalid sorting and price filter fields return HTTP 500 | Bug – Medium |
| [#14](https://github.com/AndrewDobbinsQA/playwright-automation/issues/14) | Missing required search parameter accepted | Bug – Low |
| [#15](https://github.com/AndrewDobbinsQA/playwright-automation/issues/15) | Hammer search excludes Sledgehammer | Bug – Medium |
| [#16](https://github.com/AndrewDobbinsQA/playwright-automation/issues/16) | Rental filtering documentation clarification | Task |
| [#17](https://github.com/AndrewDobbinsQA/playwright-automation/issues/17) | Response schema and example alignment | Task |
| [#19](https://github.com/AndrewDobbinsQA/playwright-automation/issues/19) | Token refresh returns HTTP 500 for missing, malformed and tampered authentication tokens | Bug – Medium |
| [#21](https://github.com/AndrewDobbinsQA/playwright-automation/issues/21) | Authentication API documentation alignment | Task |
| [#24](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24) | Updating customer profile through UI removes existing house number | Bug – High |

Regression coverage for #12 asserts the documented contract. Regression coverage for #19 asserts appropriate client error responses and distinguishes between the observed exception signatures. Regression coverage for #24 verifies preservation of existing customer data following a UI profile update through API and database comparisons. Severity was raised to High following confirmation of persisted data loss; downstream delivery impact has not been independently verified.

Database exploration included schema and constraint inspection, catalogue relationships, seeded data and Laravel validation rules. Potential rules not established by the available evidence were excluded from the initial automated checks.

Performance exploration used progressively increased virtual-user concurrency, repeated sustained workloads and granular request analysis to establish an initial measurement methodology. A naturally occurring catalogue p99 threshold violation and controlled negative-path tests were retained as validation evidence rather than classified as documented application defects.

Further regression scenarios for other findings are deferred until intended behaviour is established, avoiding assertions that encode unsupported assumptions.

Documentation tasks distinguish observed response differences from confirmed formal schema violations.

Additional findings identified during automated regression implementation are recorded against the associated issues, maintaining traceability between exploratory testing, defect investigation and automated coverage.

## Development Workflow

Development follows a structured, issue-driven workflow:

1. Create a GitHub issue with defined scope and acceptance criteria.
2. Create a dedicated development branch.
3. Implement and locally validate the changes.
4. Commit changes using meaningful conventional commit messages.
5. Create a pull request referencing the associated issue.
6. Validate the changes through GitHub Actions.
7. Review and merge the pull request into `main`.
8. Remove completed development branches.

The project uses GitHub Issues and GitHub Projects to track development progress and planned enhancements.

Exploratory testing findings are tracked separately from implementation issues, allowing application defects and documentation tasks to remain visible without preventing the delivery of meaningful automated regression coverage.

## Development Roadmap

The framework is under active development.

### Implemented

- [x] Initial Playwright and TypeScript framework
- [x] Page Object Model
- [x] Environment variable configuration
- [x] Homepage smoke test
- [x] Positive and negative UI authentication tests
- [x] Product search and filtering tests
- [x] Parameterised UI test scenarios
- [x] Reusable assertion helpers
- [x] Order-independent product collection validation
- [x] Cross-browser test execution
- [x] Docker-based CI test environment
- [x] GitHub Actions integration
- [x] TypeScript validation
- [x] HTML reporting and trace configuration
- [x] Initial project documentation
- [x] Dedicated REST API project and environment configuration
- [x] Reusable API clients, typed response models and layered assertions
- [x] Product catalogue, detail, related product and search API coverage
- [x] Cross-endpoint data consistency validation
- [x] Expected failure handling and defect traceability
- [x] Authentication API test coverage
- [x] Account lockout and failed login attempt reset validation
- [x] Customer and administrator profile validation
- [x] JWT lifecycle, token refresh and logout validation
- [x] Reusable fixtures and automated test data management
- [x] Fixture composition and reusable authentication setup
- [x] Isolated temporary customer provisioning and cleanup
- [x] Shared API fixture layer and independent combined browser projects
- [x] Combined UI and API test scenarios
- [x] API-driven UI validation and independent verification of persisted profile changes
- [x] Condition-based synchronisation of asynchronously populated profile forms

- [x] BrowserStack Automate and Local integration
- [x] Selected remote UI and combined UI/API execution on Chrome, Edge and Firefox
- [x] Dedicated BrowserStack GitHub Actions workflow and CI execution validation
- [x] Controlled cloud report publication and infrastructure cleanup
- [x] Post-merge manual BrowserStack workflow dispatch validation

- [x] Dedicated MariaDB database project and environment configuration
- [x] Reusable typed database client and worker-scoped connection pool fixture
- [x] Read-only product catalogue integrity validation
- [x] Local database execution and standard CI workflow integration
- [x] Combined UI, API and database validation across three existing scenarios (local and standard CI validation)
- [x] Database-level defect evidence and conditional BrowserStack database configuration (Chrome CI persistence validation complete)
- [x] Expected-failure helper, safeguard reporter and ten independent framework regression scenarios (local and CI validation complete)
- [x] Framework regression gates in the standard Playwright and BrowserStack CI workflows (runtime validation complete)
- [x] Expected-failure safeguards validated in standard CI and BrowserStack, including controlled SDK exit-status propagation
- [x] Refreshed technical report and clickable repository README banner

- [x] Independent Grafana k6 and TypeScript API performance layer
- [x] Catalogue browsing and product details performance workloads with reusable clients and runtime response checks
- [x] Baseline investigation, warm-up isolation, deterministic product selection and performance thresholds
- [x] Dedicated API-only performance CI workflow with granular metrics, logs and execution environment metadata
- [x] Local and CI performance validation, including controlled threshold failure, evidence retention and recovery
- [x] Post-merge manual performance workflow dispatch validation
- [x] Refresh technical report and portfolio presentation to incorporate API performance testing

- [x] Responsive GitHub Pages portfolio with six dedicated framework capability pages and recorded execution evidence
- [x] API performance dashboard with response times, latency percentiles, throughput and reliability comparisons
- [x] Branded portfolio sharing preview
- [x] ENG-001 — Automation coding standards and best practices (Version 1.1) with interactive testing-layer selection and test-data lifecycle
- [x] ENG-002 — Pull request review guidelines (Version 1.1) with interactive review lifecycle and proportionate validation
- [x] ENG-003 — Contributor onboarding guide (Version 1.0) with interactive testing pyramid and visual learning resources
- [x] ENG-004 — Responsible AI-assisted development guidelines (Version 1.0) with interactive learning resources and cross-references
- [x] Architecture decision library with ten retrospective records, reusable template and lifecycle guidance
- [x] ADR-011 and versioned execution evidence contract with strict schema validation and independent runtime and compile-time safeguards (local validation complete)
- [x] Expected execution inventory across Playwright, BrowserStack and k6, canonical identities, capability classification, scope selection and controlled discovery (local validation complete)
- [x] Integrated structural and semantic evidence validation, including independent inventory reconciliation, functional and performance outcome validation, completeness calculation and structured diagnostics
- [x] Opt-in execution capture and source-specific adapters for Playwright, BrowserStack and k6, with validated local evidence artefacts and independent safeguards (local integration validation complete)
- [x] Engineering documentation hub with a reusable static HTML document layout, version metadata and Markdown generation
- [x] Controlled owner-only self-service console with live targeted functional, full regression, API performance and BrowserStack execution, independently verified evidence links and server-enforced resource limits
- [x] Interactive diagram enhancements and cross-reference review across ENG-001, ENG-002 and ENG-003

### Planned

The following development opportunities reflect the current direction of the framework. Priorities are reviewed regularly and may evolve as new requirements, technical findings and learning opportunities emerge.

#### Accessible Execution and Reporting

- [ ] Complete the dynamic results foundation with CI collection and controlled publication (validated aggregation, inventory association, controlled ingestion, dashboard projection, CI capture, publication admission, persistent history and trusted publication workflow implemented; genuine main deployment validation pending)
- [ ] Validate and publish dynamic reporting across all framework capabilities while retaining traceable execution evidence (local preview integration implemented)
- [ ] Extend execution history and browser-local freshness indicators with comparable historical trend calculations and charts
- [ ] Introduce a release readiness dashboard with transparent criteria, documented expected failures, unexpected failures and evidence freshness; support informed decisions rather than imply release approval
- [ ] Validate self-service handover through practical execution and results interpretation with an explicitly authorised stakeholder (the operator guide is documented; the initial demonstration remains owner-only)
- [ ] Publish a test execution and results guide covering available execution environments, outcome interpretation and failure investigation

#### Framework Development

- [ ] Extend API performance coverage and explore additional load models, stress, spike and soak testing
- [ ] Automated README metrics using the dynamic results foundation
- [ ] Historical performance trends and observability exploration
- [ ] Additional CI quality gates
- [ ] Accessibility testing
- [ ] Test management integration

#### Further Test Coverage

- [ ] Payment API test coverage
- [ ] Shopping cart functionality tests
- [ ] End-to-end checkout scenarios
- [ ] Time-based One-Time Password (TOTP) authentication coverage
- [ ] Behaviour-Driven Development (BDD) with Cucumber exploration

#### Ongoing Investigations and Improvements

- [ ] Investigate remote HTTP QUERY compatibility with BrowserStack Support
- [ ] Investigate remote WebKit rendering failures with BrowserStack Support
- [ ] Continued framework refinement and reusable components
- [ ] Enhanced reporting and failure diagnostics

The roadmap prioritises meaningful test coverage, maintainability and sustainable engineering practices over test volume.

## Acknowledgements

This project is tested with BrowserStack.

[BrowserStack](https://www.browserstack.com/) provides the cloud browser testing platform used for the remote execution scenarios described above.

## Licence

This project is licensed under the [MIT Licence](LICENSE).

The Toolshop application and third-party dependencies remain subject to
their respective licences.

The portfolio demonstration soundtrack is licensed separately; see the
[soundtrack licensing record](licenses/portfolio-demonstration-soundtrack.md).

## Author

**Andrew Dobbins**

Senior Test Engineer | Test Automation Engineer

[GitHub Profile](https://github.com/AndrewDobbinsQA) · [LinkedIn](https://www.linkedin.com/in/andrewdobbinsqa/)
