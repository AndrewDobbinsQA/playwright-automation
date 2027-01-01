# Contributor onboarding guide

| Document information | |
| --- | --- |
| Document reference | ENG-003 |
| Version | 1.1 |
| Status | Published |
| Author and maintainer | Andrew Dobbins |
| Review date | 1 January 2027 |
| Audience | New and existing automation contributors |
| Category | Engineering standards |
| Summary | A practical journey from first test execution to confident contribution. |

Version 1.1 adds architecture decision cross-references to support contributor learning; the existing onboarding journey remains unchanged.

## Contents

- [1. Purpose and onboarding objectives](#1-purpose-and-onboarding-objectives)
- [2. Understanding the framework](#2-understanding-the-framework)
- [3. Prerequisites and environment setup](#3-prerequisites-and-environment-setup)
- [4. Your first automated test execution](#4-your-first-automated-test-execution)
- [5. Understanding results and investigating failures](#5-understanding-results-and-investigating-failures)
- [6. Navigating the framework](#6-navigating-the-framework)
- [7. Making your first contribution](#7-making-your-first-contribution)
- [8. Troubleshooting common difficulties](#8-troubleshooting-common-difficulties)
- [9. Progressive learning and onboarding checklist](#9-progressive-learning-and-onboarding-checklist)

## 1. Purpose and onboarding objectives

This guide supports new contributors in becoming confident and independent users of the automation framework.

It is intended for individuals with varying levels of technical experience, including software testers developing their automation skills, experienced automation engineers joining the project and developers contributing to quality engineering activities.

Contributors are not expected to understand every aspect of the framework before making their first contribution.

The onboarding journey progressively introduces the knowledge and practical skills required to:

- Understand the purpose of the framework.
- Establish a working development environment.
- Execute automated tests independently.
- Interpret results and investigate failures.
- Make reliable and maintainable contributions.
- Participate in constructive engineering reviews.

The guide complements the [repository README](https://github.com/AndrewDobbinsQA/playwright-automation#readme), [ENG-001 — Automation coding standards and best practices](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) and [ENG-002 — Pull request review guidelines](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html) by providing a practical learning journey rather than repeating detailed technical reference material.

## 2. Understanding the framework

### 2.1 What does the framework do?

The framework automatically verifies the behaviour of the Practice Software Testing Toolshop application, an online shop providing functionality such as product browsing, searching, filtering and customer account management.

Its objective is to provide meaningful confidence in application quality through repeatable testing and actionable results.

### 2.2 Understanding the testing layers

Different types of testing provide different levels of confidence.

| Testing approach | What it verifies | Practical example |
| --- | --- | --- |
| Standalone UI (user interface) | Behaviour experienced by a user | Searching for products through a browser |
| Standalone API (application programming interface) | Behaviour of application services | Requesting product catalogue information |
| Standalone database | Integrity of stored data | Checking product record attributes |
| Combined UI/API | Consistency between the browser and application services | Logging in as an API-provisioned customer |
| Combined UI/API/database | Consistency across visible behaviour, services and stored data | Verifying customer profile updates |
| API performance | Application responsiveness and reliability under a defined workload | Measuring product catalogue response times |

The testing pyramid illustrates how broad, lower-level coverage can support a smaller number of higher-level user journeys. Performance testing complements functional coverage.

![Illustrative testing pyramid: UI and combined scenarios at the top, API and database coverage in the middle, application unit tests at the base (outside the current framework scope), and API performance testing alongside the functional layers.](../assets/diagrams/testing-pyramid.svg)

The pyramid is a conceptual guide, not a representation of actual framework test counts. API and database tests can span levels depending on their scope; combined scenarios deliberately cross layers. Application unit tests are outside the current framework scope. The independent framework regression tests validate the automation infrastructure itself.

New contributors should initially focus on the testing approaches most relevant to their responsibilities. Broader framework knowledge can be developed progressively.

### 2.3 Understanding execution environments

The framework supports several execution environments:

- **Local execution:** Run and investigate tests on your own workstation.
- **Continuous integration (CI):** Automatically validate repository changes using GitHub Actions.
- **Cloud browser execution:** Run selected browser-based scenarios remotely through BrowserStack.

Local execution provides a useful starting point for learning and experimentation. CI and cloud execution introduce additional validation capabilities as contributors become more familiar with the framework.

### 2.4 Supporting resources

| Resource | When to use it |
| --- | --- |
| [Portfolio website](https://andrewdobbinsqa.github.io/playwright-automation/) | Explore framework capabilities and execution evidence |
| [Technical report](https://andrewdobbinsqa.github.io/playwright-automation/technical-report.html) | Understand architecture and engineering decisions |
| [Repository README](https://github.com/AndrewDobbinsQA/playwright-automation#readme) | Find detailed setup, configuration and execution instructions |
| [ENG-001](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) | Understand coding standards and recommended practices |
| [ENG-002](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html) | Prepare and participate in pull request reviews |
| [ENG-004](https://andrewdobbinsqa.github.io/playwright-automation/standards/responsible-ai-development-guidelines.html) | Use AI assistance responsibly when learning, developing and validating contributions |
| [Architecture decision records](https://andrewdobbinsqa.github.io/playwright-automation/architecture/) | Understand the rationale and trade-offs behind important framework decisions |

Start with [ADR-003 — Independent testing layers](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-003-independent-testing-layers.html) to understand why the framework separates and combines different forms of validation. When exploring published results, [ADR-011 — Standardised execution evidence](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-011-standardised-execution-evidence.html) explains how the execution records are validated and what their completeness and provenance mean.

## 3. Prerequisites and environment setup

### 3.1 Required tools

The following tools support a local development environment.

| Tool | Purpose |
| --- | --- |
| Git | Download the framework and manage code changes. |
| Node.js 24 | Provide the runtime for the automation framework. |
| npm 11 | Install and manage project dependencies. |
| Docker and Docker Compose | Provide a consistent, isolated application environment. |
| Visual Studio Code (recommended) | Edit, develop and investigate tests. |

Grafana k6 and a BrowserStack account are only required when exploring their respective execution capabilities.

Contributors do not need prior experience with every tool before beginning the onboarding journey.

### 3.2 Recommended learning

Contributors unfamiliar with the technology stack should progressively develop their understanding of:

- Basic terminal commands and directory navigation.
- Git branches, commits and pull requests.
- TypeScript fundamentals.
- Playwright locators, assertions and test execution.
- Docker containers and application services.

These concepts can be explored alongside practical framework experience rather than treated as prerequisites that must be mastered in advance. For guidance on using AI as a learning resource while developing independent engineering judgement, see [ENG-004, section 8](https://andrewdobbinsqa.github.io/playwright-automation/standards/responsible-ai-development-guidelines.html#8-contributor-development).

### 3.3 Preparing the automation framework

Clone the automation repository:

```bash
git clone https://github.com/AndrewDobbinsQA/playwright-automation.git
cd playwright-automation
```

Install the project dependencies:

```bash
npm ci
```

Install Chromium for the initial browser-based exercises:

```bash
npx playwright install chromium
```

Additional browser engines can be installed as contributors progress to cross-browser testing.

Verify that the framework passes TypeScript compilation:

```bash
npx tsc --noEmit
```

Successful compilation should complete without reporting errors.

### 3.4 Preparing the application under test

The automation framework and Toolshop application are maintained in separate repositories.

```text
Projects/
├── playwright-automation/
└── practice-software-testing/
```

Follow the [initial application setup instructions](https://github.com/AndrewDobbinsQA/playwright-automation#initial-application-setup) in the README to provision the pinned Toolshop application revision.

Using a consistent application revision helps ensure that contributors develop and execute tests against a predictable baseline. The initial provisioning sequence has been validated in CI on Ubuntu; platform-specific considerations are documented in the README.

### 3.5 Configuring the environment

For a new checkout without an existing local configuration, create a file using the supplied template:

```bash
cp .env.example .env
```

The configuration file defines application URLs, test account credentials and database connection settings.

Only configure the credentials required for the testing capabilities being explored. Use a dedicated test environment rather than a production or shared public application for stateful and performance workloads.

Credentials must not be committed to the repository or hardcoded within test specifications.

Refer to the [environment configuration guidance](https://github.com/AndrewDobbinsQA/playwright-automation#environment-configuration) for detailed requirements.

### 3.6 Verifying application readiness

Before executing application tests, confirm that the required services are accessible.

| Service | Local address |
| --- | --- |
| Toolshop frontend | `http://localhost:4200` |
| REST API — product catalogue | `http://localhost:8091/products` |
| API documentation | `http://localhost:8091/api/documentation` |

Open these addresses locally or use the [application readiness checks](https://github.com/AndrewDobbinsQA/playwright-automation#application-readiness) in the README.

The framework does not automatically start the application during local test execution.

## 4. Your first automated test execution

### 4.1 Starting with a simple scenario

The homepage test provides an accessible introduction to automated testing without requiring authentication credentials or complex test data.

From the automation repository, execute:

```bash
npx playwright test tests/ui/homepage.spec.ts --project=chromium
```

This instructs Playwright to execute a specific test specification using the Chromium browser engine.

### 4.2 Understanding the test

The homepage test performs three principal activities.

![Homepage test sequence: navigate to the Toolshop homepage, validate the URL, validate the visibility of the Toolshop title element, then pass if all expected conditions are satisfied.](../assets/diagrams/homepage-test-flow.svg)

The [existing implementation](https://github.com/AndrewDobbinsQA/playwright-automation/blob/main/tests/ui/homepage.spec.ts) demonstrates these activities:

```typescript
test('homepage loads successfully', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL('/');

  await expect(
    page.locator('[title="Practice Software Testing - Toolshop"]')
  ).toBeVisible();
});
```

An assertion defines a condition that must be satisfied for the test to pass.

This scenario establishes basic confidence that the application can be accessed and displays the expected homepage element.

### 4.3 Understanding the expected result

A successful execution should report an outcome similar to the following.

```text
Running 1 test

  ✓ [chromium] › homepage.spec.ts › homepage loads successfully

  1 passed
```

This output is illustrative. Execution duration and formatting may vary.

By default, Playwright executes browser tests in headless mode, meaning that the browser is not visibly displayed during execution.

### 4.4 Observing the test

To watch the browser interact with the application, execute the same test in headed mode:

```bash
npx playwright test tests/ui/homepage.spec.ts --project=chromium --headed
```

Playwright also provides an interactive interface for exploring and executing tests:

```bash
npx playwright test --ui
```

This provides an accessible way for new contributors to explore individual scenarios as their confidence develops.

### 4.5 Viewing the execution report

Open the latest Playwright HTML report:

```bash
npx playwright show-report
```

The report provides information about executed tests, their outcomes and available diagnostic evidence.

Contributors should become comfortable reviewing execution results rather than relying exclusively on the terminal summary.

## 5. Understanding results and investigating failures

### 5.1 Understanding test outcomes

Executing automated tests is only valuable when their results are understood and acted upon appropriately.

| Outcome | Meaning |
| --- | --- |
| Passed | The test satisfied its expected conditions. |
| Failed | The test did not satisfy its expected conditions or encountered an execution error. |
| Expected failure | A recognised application defect has been encountered and validated against its documented failure conditions. |
| Skipped | The test was not executed. |
| Flaky | The test failed initially but passed during a subsequent retry. |

A successful execution does not establish that an application is free from defects. It provides confidence in the behaviour covered by the executed tests.

### 5.2 Understanding why a test failed

An unsuccessful test does not necessarily indicate an application defect.

Potential causes include:

- Incorrect application behaviour.
- An issue within the automated test.
- Unexpected or unavailable test data.
- Incorrect environment configuration.
- Unavailable application services.
- Synchronisation or timing issues.

Contributors should investigate the available evidence before determining the cause of a failure.

### 5.3 A structured approach to investigation

![Failure investigation flow: review the report, verify the environment, reproduce and investigate, determine the cause, then document an application defect, correct the automation or resolve the environment issue. If unclear, retain evidence and seek assistance. Validate and communicate the outcome.](../assets/diagrams/failure-investigation.svg)

Contributors should avoid repeatedly executing failing tests without investigating the underlying cause.

### 5.4 Using diagnostic tools

The framework provides several mechanisms to support failure investigation.

| Tool | When to use it |
| --- | --- |
| Terminal output | Quickly identify unsuccessful tests and assertion errors. |
| HTML report | Review individual test outcomes and diagnostic attachments. |
| Headed mode | Observe browser behaviour during execution. |
| Playwright UI mode | Explore individual scenarios and their execution steps. |
| Trace Viewer | Investigate browser interactions, network activity and application state. |
| Docker logs | Investigate application service and provisioning issues. |

To explicitly collect a trace during local investigation:

```bash
npx playwright test tests/ui/homepage.spec.ts --project=chromium --trace on
```

Execution evidence should be reviewed for sensitive information before being shared.

### 5.5 Recognising expected failures

The framework deliberately retains regression coverage for documented application defects.

For example, [issue #12](https://github.com/AndrewDobbinsQA/playwright-automation/issues/12) records an API defect where invalid product identifiers result in an HTTP 500 response rather than the documented HTTP 404 response.

The corresponding automated tests retain their original expectations while recognising the specific known defect.

This allows the framework to:

- Maintain visibility of unresolved defects.
- Continue validating unrelated application behaviour.
- Identify unexpected changes in failure behaviour.
- Recognise when a defect has been resolved.

Expected failures must not be interpreted as conventional passes.

Contributors should review the execution report, safeguard diagnostics and overall execution status together. Further guidance is available in [ENG-001](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) and the [technical report](https://andrewdobbinsqa.github.io/playwright-automation/technical-report.html).

### 5.6 Communicating findings

When communicating an investigation outcome, include:

- The affected scenario and execution environment.
- Expected and actual behaviour.
- Relevant diagnostic evidence.
- Whether the issue can be reproduced.
- The identified cause, or any remaining uncertainty.
- Recommended next steps.

Clear communication allows other contributors to understand findings without unnecessarily repeating the investigation.

## 6. Navigating the framework

### 6.1 Understanding the repository structure

The framework separates responsibilities to promote readability, maintainability and reuse.

New contributors should familiarise themselves with the following directories.

| Directory | Responsibility |
| --- | --- |
| `tests/` | Automated test specifications. |
| `pages/` | Reusable browser interactions and page objects. |
| `api/` | REST API clients, response types and assertions. |
| `database/` | Database connectivity, configuration and record types. |
| `fixtures/` | Reusable test prerequisites and lifecycle management. |
| `helpers/` | Shared validation and reliability utilities. |
| `reporters/` | Custom execution reporting and safeguards. |
| `performance/` | Independent k6 performance testing. |
| `.github/workflows/` | Automated execution and publishing workflows. |
| `docs/` | Engineering documentation and portfolio content. |
| `scripts/` | Documentation generation utilities. |

The complete [directory structure](https://github.com/AndrewDobbinsQA/playwright-automation#repository-structure) is maintained in the repository README.

### 6.2 Understanding how components work together

Consider the existing [product search scenarios](https://github.com/AndrewDobbinsQA/playwright-automation/blob/main/tests/ui/products.spec.ts).

The test specification defines the behaviour being verified, while reusable framework components provide the browser interactions and validation mechanisms.

![Product search component relationships: the test specification uses ProductsPage to interact with Toolshop and shared assertions to validate the returned product names.](../assets/diagrams/product-search-components.svg)

For example, the test specification uses the page object's reusable search method:

```typescript
await productsPage.search(searchTerm);
```

The underlying [page object](https://github.com/AndrewDobbinsQA/playwright-automation/blob/main/pages/ProductsPage.ts) provides the implementation:

```typescript
async search(searchTerm: string) {
  await this.searchInput.fill(searchTerm);
  await this.searchButton.click();
}
```

This separation allows contributors to understand the purpose of a test without needing to understand every underlying browser interaction immediately.

### 6.3 Selecting the appropriate testing layer

Before adding automated coverage, consider the behaviour being verified and the risks associated with it.

| Requirement | Suggested starting layer |
| --- | --- |
| Verify that a search field is visible and usable. | UI |
| Verify product search matching rules. | REST API |
| Verify stored product attributes. | Database |
| Verify that a customer profile update persists correctly. | Combined UI/API/database |
| Verify API responsiveness under a defined workload. | Performance |

These examples illustrate starting points rather than mandatory rules.

Additional layers should be introduced where they provide meaningful confidence that cannot be achieved through simpler coverage alone.

Refer to [ENG-001](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) for detailed risk-based testing and testing-layer selection principles.

### 6.4 Learning through existing implementations

Before developing new automated tests, contributors are encouraged to explore existing scenarios and identify established patterns.

Consider:

- How tests are named and organised.
- How configuration and test data are managed.
- How reusable components are implemented.
- How assertions communicate their intentions.
- How failures are reported and investigated.

Understanding existing conventions helps contributors make consistent changes and avoid unnecessary duplication.

## 7. Making your first contribution

### 7.1 Starting with a manageable change

A first contribution should provide an opportunity to become familiar with the development workflow without introducing unnecessary complexity.

Suitable initial contributions include:

- Improving an existing assertion's diagnostic message.
- Extending an established test scenario.
- Improving reusable test data.
- Correcting or clarifying engineering documentation.

Contributors should agree the scope of their change before beginning implementation and work on a dedicated branch, not directly on main.

### 7.2 Practical exercise

Consider the existing homepage test introduced in section 4.

An initial contribution could involve improving the diagnostic information provided by the URL assertion.

**Existing implementation**

```typescript
await expect(page).toHaveURL('/');
```

**Illustrative improvement**

```typescript
await expect(
  page,
  'Toolshop homepage URL'
).toHaveURL('/');
```

The expected behaviour remains unchanged, but the assertion provides additional context when investigating an unsuccessful result.

This exercise introduces contributors to making a small, understandable change without altering application coverage. It illustrates a potential contribution rather than asserting that the framework already contains this change.

### 7.3 Validating the contribution

Execute the TypeScript compilation check:

```bash
npx tsc --noEmit
```

Execute the affected test:

```bash
npx playwright test tests/ui/homepage.spec.ts --project=chromium
```

Consider whether the change requires additional regression coverage before submitting it for review.

Refer to [ENG-001](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) for implementation and validation expectations.

### 7.4 Participating in peer review

Once the contribution has been validated, prepare a pull request following [ENG-002](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html).

Contributors should view the review process as an opportunity to develop their understanding of the framework, receive constructive feedback and share knowledge.

As confidence develops, contributors should also begin participating in reviews of changes made by others.

## 8. Troubleshooting common difficulties

New contributors may encounter difficulties when establishing their environment or executing tests for the first time.

| Symptom | Recommended starting point |
| --- | --- |
| Dependency installation fails | Verify the Node.js and npm versions against the README. |
| Browser executable is missing | Install the browser required by the selected Playwright project. |
| Docker commands fail | Confirm that the Docker engine is running. |
| Toolshop is unavailable | Check container status, application readiness and relevant service logs. |
| Authentication fails | Verify the configured test account credentials and seeded application data. |
| Database connection fails | Verify connection settings and database availability. |
| No tests are discovered | Check the specification path and selected Playwright project. |
| Tests fail unexpectedly | Follow the [investigation approach in section 5](#5-understanding-results-and-investigating-failures). |

Detailed configuration and environment management instructions remain available in the [repository README](https://github.com/AndrewDobbinsQA/playwright-automation#readme).

When seeking assistance, provide the attempted command, relevant environment information and error output.

Remove credentials and other sensitive information before sharing diagnostic evidence.

Asking for assistance is an expected part of onboarding and should be encouraged.

## 9. Progressive learning and onboarding checklist

### 9.1 Progressive learning milestones

Contributors develop confidence through practical experience rather than being expected to understand the entire framework immediately.

1. **Orientation:** Understand the framework's purpose, testing capabilities and supporting documentation.
2. **Independent execution:** Establish the local environment, execute existing tests and review their results.
3. **First contribution:** Make, validate and submit a manageable change for review.
4. **Broader framework understanding:** Explore additional testing layers, reusable components and execution environments.
5. **Collaborative engineering:** Participate in peer reviews, share knowledge and support other contributors.

Progression should reflect individual experience, development objectives and project responsibilities rather than a fixed timescale.

### 9.2 Onboarding checklist

The following checklist can be used by contributors and mentors to identify progress and areas requiring additional support.

**Understanding**

- Understand the framework's purpose and testing capabilities.
- Locate the README and engineering documentation.
- Understand the responsibilities of the different testing layers.

**Independent execution**

- Establish and verify the local development environment.
- Successfully execute an existing automated test.
- Review an HTML execution report.
- Understand conventional passes, expected failures and unexpected failures.

**Contribution**

- Locate relevant specifications and reusable components.
- Complete and validate an initial contribution.
- Participate in a pull request review.
- Communicate findings and seek assistance when required.

Completing this checklist establishes a foundation for continued development. It does not represent an expectation of complete framework expertise.

### 9.3 Continuing development

Contributors are encouraged to progressively expand their technical knowledge, explore additional testing capabilities and contribute improvements to the framework and its supporting documentation.

Feedback from new contributors should be used to identify opportunities to simplify future onboarding.

**Effective onboarding is a continuous engineering activity rather than a one-time introduction.**
