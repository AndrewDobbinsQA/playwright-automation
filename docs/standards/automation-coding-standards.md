# Automation coding standards and best practices

| Document information | |
| --- | --- |
| Document reference | ENG-001 |
| Version | 1.2 |
| Status | Published |
| Author and maintainer | Andrew Dobbins |
| Review date | 1 January 2027 |
| Audience | Automation contributors and reviewers |
| Category | Engineering standards |
| Summary | Guidance for reliable, readable and maintainable automation. |

The examples in this document are based on the [framework revision reviewed on 19 December 2026](https://github.com/AndrewDobbinsQA/playwright-automation/tree/9abeedb13db81e0cbd225d1be28cd0baa569910c). Code examples are either selected extracts from the framework or clearly labelled illustrations. They are not standalone tests. The [technical report](https://andrewdobbinsqa.github.io/playwright-automation/technical-report.html) describes the architecture and implementation in greater detail; this document establishes expectations for future contributions.

For a practical introduction to the framework and its execution environments, start with [ENG-003 — Contributor onboarding guide](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html). For guidance on reviewing contributions against these standards, refer to [ENG-002 — Pull request review guidelines](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html).

Version 1.2 adds architecture decision cross-references to complement the existing learning resources and guidance. The engineering expectations remain unchanged.

## Contents

- [1. Purpose and scope](#1-purpose-and-scope)
- [2. Core engineering principles](#2-core-engineering-principles)
- [3. Risk-based test design and testing-layer selection](#3-risk-based-test-design-and-testing-layer-selection)
- [4. Coding conventions and readability](#4-coding-conventions-and-readability)
- [5. Reusability and abstraction](#5-reusability-and-abstraction)
- [6. Test isolation, data management and synchronisation](#6-test-isolation-data-management-and-synchronisation)
- [7. Assertions, failure diagnostics and expected-failure safeguards](#7-assertions-failure-diagnostics-and-expected-failure-safeguards)
- [8. Local and continuous integration validation](#8-local-and-continuous-integration-validation)

## 1. Purpose and scope

These standards establish a consistent approach to developing and maintaining reliable, readable and sustainable test automation. They support contributors with varying levels of technical experience, explaining both the expected practices and the reasoning behind them.

They apply to user interface (UI), REST API, database, combined cross-layer and performance testing, together with supporting framework components and utilities.

The objective is not simply to increase the number of automated tests, but to provide meaningful confidence in software quality and support informed delivery decisions.

### Understanding the standards

| Term | Meaning |
| --- | --- |
| **MUST** | A mandatory requirement. |
| **MUST NOT** | A prohibited practice. |
| **SHOULD** | A recommended practice that may be adapted where justified. |
| **MAY** | An optional approach that can be adopted where appropriate. |

Where a deviation from a mandatory standard is necessary, its reasoning, associated risks and agreed approach MUST be documented and reviewed before proceeding. Recommendations are guidance, not arbitrary rules.

### Responsibilities and knowledge sharing

Contributors are responsible for understanding the purpose of their changes, applying these standards and communicating validation evidence and limitations. Reviewers should provide constructive feedback, explain engineering decisions and help contributors build confidence. The maintainer is responsible for keeping the guidance relevant, considering feedback and reviewing exceptions. All contributors are encouraged to raise improvements and share what they learn.

### Document maintenance

Engineering documents have a stable identifier, version, maintainer and review date. Draft development may use versions such as 0.1; version 1.0 identifies the first published edition. Subsequent substantive updates should increment the version, using a minor increment for compatible additions or clarifications and a major increment for significant changes to expectations. Git history records the detailed changes. These standards are living guidance: an agreed change to a standard should be reflected in the version-controlled document.

## 2. Core engineering principles

### 2.1 Quality over quantity

Automation should prioritise meaningful coverage rather than the total number of automated tests. Tests should address identifiable risks, verify important application behaviours and provide information that supports delivery decisions.

### 2.2 Test at the appropriate layer

Validation should be performed at the most appropriate layer, balancing confidence, execution cost and maintainability. Not every application behaviour requires browser interaction.

### 2.3 Reliability over apparent success

Automation must provide trustworthy results. Passing tests should represent successful verification, not the suppression of errors or weakening of assertions. Known defects should remain visible and distinguishable from successful validation.

### 2.4 Maintainability by design

Automation should be treated with the same engineering discipline as application code. Readable implementations, clear responsibilities and appropriate reuse reduce maintenance effort. The [architecture decision library](https://andrewdobbinsqa.github.io/playwright-automation/architecture/) records the rationale for significant existing architectural decisions.

### 2.5 Independence and repeatability

Tests should produce consistent outcomes under equivalent conditions. Wherever practical, they should manage their prerequisites and avoid dependencies on execution order, shared data or other tests.

### 2.6 Actionable feedback

Failure results should help identify what failed, why it may have failed and where investigation is required.

### 2.7 Accessibility and shared ownership

Automation should not depend on the knowledge of one individual. Code, documentation, execution mechanisms and results should support collaboration, knowledge transfer and contributors with different levels of technical experience.

### 2.8 Continuous improvement

Contributors should be encouraged to identify improvements, challenge existing approaches constructively and share lessons learned.

## 3. Risk-based test design and testing-layer selection

### 3.1 Risk-based testing

Risk-based testing prioritises testing according to the likelihood of a failure and its potential impact on users, data or business operations.

Contributors **MUST** understand the purpose of a test and the behaviour it is intended to verify before implementing it. They **SHOULD** consider:

- Business and customer impact.
- Likelihood of failure, complexity and recent changes.
- Frequency of use and historical defects.
- Existing coverage and gaps.

Higher-risk behaviours should receive greater testing attention. Consider successful, unsuccessful and boundary conditions (values at or near the limits of acceptable behaviour) according to the risk. Reassess priorities as the application evolves.

**Practical example — customer account lockout.** Direct API tests verify the failed login attempt counter, rejection of valid credentials after account lockout and resetting the counter following successful authentication below the threshold. This provides targeted coverage of an authentication rule without repeated browser interactions.

[View account lockout specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/api/auth/account-lockout.spec.ts).

### 3.2 Selecting the appropriate testing layer

Contributors **SHOULD** select the simplest testing layer, or combination of layers, that provides sufficient confidence in the behaviour being verified.

| Approach | Appropriate use |
| --- | --- |
| Unit | Individual functions and isolated business logic. |
| UI | User interactions, navigation and visible application behaviour. |
| REST API | Business rules, service responses, validation and error handling. |
| Database | Stored data, field constraints and data integrity. |
| Combined | Behaviour requiring verification across multiple application layers. |
| Performance | Response times, throughput and reliability under defined workloads. |

Unit testing is included for wider engineering context, not as a claim of application unit-test coverage in this framework.

Testing at a lower layer can reduce execution time, maintenance overhead and unnecessary dependencies, but must not come at the expense of important user-facing behaviour.

Use the following selection aid to explore which approach provides the evidence needed for a particular risk. Multiple approaches may be appropriate where they provide distinct confidence.

![Testing-layer selection: user-facing behaviour (UI), service behaviour (REST API), stored data (database), cross-layer checks (combined), isolated application logic (unit testing, outside current scope) and behaviour under load (API performance). Choose the simplest sufficient approach.](../assets/diagrams/testing-layer-selection.svg)

For an introduction to how the layers relate to one another, see the interactive testing pyramid in [ENG-003, section 2.2](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html#22-understanding-the-testing-layers). [ADR-003 — Independent testing layers](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-003-independent-testing-layers.html) records the architectural rationale for independent and combined execution.

**Practical example — product search.**

| UI automation | REST API automation |
| --- | --- |
| Search interaction, displayed product names and counts, captions and empty-state messages. | Partial and exact matching, case handling, whitespace, empty terms, pagination, boundary conditions, response structure and identifiers. |

The API tests provide detailed coverage of search behaviour whilst the UI tests retain verification of the customer experience.

[View UI specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/ui/products.spec.ts) · [View API specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/api/products/search.spec.ts).

### 3.3 Cross-layer verification

Where a user action changes application state, contributors **SHOULD** consider independent API or database verification. A successful UI confirmation does not necessarily demonstrate that intended changes have been persisted correctly.

**Practical example — customer profile integrity.**

1. Retrieve the original customer profile through the REST API.
2. Retrieve and verify the original database record.
3. Update the phone number and city through the UI.
4. Retrieve updated state independently through the API and database.
5. Verify that intended changes have been saved and that unmodified attributes remain intact.

This approach identified a defect where an existing house number was lost following a profile update, despite the UI reporting success.

[View combined specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts) · [View defect #24](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24).

### 3.4 Avoiding unnecessary duplication

Contributors **SHOULD** review existing coverage before introducing new scenarios. Coverage across multiple layers is justified when each test provides distinct value or verifies a different risk; repeating every scenario at every layer should be avoided. Automation should complement, rather than replace, exploratory testing and human judgement.

## 4. Coding conventions and readability

Automation code should communicate its intent clearly. Readability should take priority over unnecessary complexity or brevity.

### 4.1 Naming conventions

Contributors **MUST** use descriptive names that communicate the purpose of files, classes, functions and variables. Follow these conventions:

| Element | Convention | Example |
| --- | --- | --- |
| Classes | PascalCase | `ProfilePage` |
| Interfaces and types | PascalCase | `CustomerProfileRecord` |
| Functions and methods | camelCase | `updateContactDetails()` |
| Variables | camelCase | `originalProfile` |
| Fixed configuration constants | UPPER_SNAKE_CASE | `MAX_LOGIN_ATTEMPTS` |
| Test specifications | kebab-case | `account-lockout.spec.ts` |

Retain external field names where they represent an API response or database structure, such as `house_number`.

**Discouraged (illustrative)**

```typescript
async update(p: string, c: string) {
  await this.phoneInput.fill(p);
  await this.cityInput.fill(c);
  await this.updateProfileButton.click();
}
```

**Recommended (framework example)**

```typescript
async updateContactDetails(phone: string, city: string) {
  await this.phoneInput.fill(phone);
  await this.cityInput.fill(city);
  await this.updateProfileButton.click();
}
```

Both implementations perform the same actions, but the recommended names communicate their purpose without further explanation.

[View ProfilePage](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/pages/ProfilePage.ts).

### 4.2 Test naming and structure

Test descriptions **MUST** communicate the behaviour being verified. Tests **SHOULD** follow a logical sequence:

| Arrange | Act | Assert |
| --- | --- | --- |
| Establish the starting conditions. | Perform the action being tested. | Verify the expected outcome. |

Each test should focus on a coherent behaviour, supported by as many related assertions as necessary.

A title such as `profile test` provides little context. The existing title `should preserve unmodified customer attributes following a UI profile update` explains the expected behaviour and makes execution reports accessible without requiring readers to inspect the code.

### 4.3 Meaningful test steps

Complex tests **SHOULD** be divided into meaningful, named steps using `test.step()`. Steps should describe the purpose of an action or verification rather than repeat its implementation.

```typescript
await test.step(
  'Verify modified customer attributes have persisted',
  async () => {
    expect(updatedProfile.phone).toBe(UPDATED_PHONE);
    expect(updatedProfile.address.city).toBe(UPDATED_CITY);
    // Additional assertions omitted for brevity.
  },
);
```

The description provides context in execution reports and helps identify where a scenario has failed.

[View customer profile specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts).

### 4.4 Type safety

Type safety helps identify incorrect use of data before code is executed. Contributors **MUST** preserve the framework's strict TypeScript configuration and **SHOULD** use explicit types where they clarify interfaces or data structures. Avoid the use of `any`, which bypasses normal type checking, unless justified.

```typescript
export interface InvalidProductName {
  id: string;
  name: string;
  name_length: number;
}
```

This interface describes the expected structure of a database query result. TypeScript types do not independently validate runtime data; appropriate assertions remain necessary.

[View product types](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/database/types/product.types.ts) · [View TypeScript configuration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tsconfig.json).

### 4.5 Code organisation

Contributors **MUST** place new code in the appropriate framework directory.

| Directory | Responsibility |
| --- | --- |
| `tests/` | Test scenarios and verification logic. |
| `pages/` | Browser interactions and page elements. |
| `api/` | API clients, types and assertions. |
| `database/` | Database access and data types. |
| `fixtures/` | Test setup, dependencies and cleanup. |
| `helpers/` | Shared supporting functionality. |
| `reporters/` | Execution reporting and safeguards. |
| `performance/` | Independent performance testing. |

### 4.6 Formatting and comments

Contributors **SHOULD** follow existing formatting conventions, use consistent formatting tools where available and avoid unnecessarily complex expressions or deep nesting. Replace unexplained values with meaningful constants where appropriate.

Comments should explain why a decision was made, including non-obvious limitations and workarounds, rather than repeat what the code communicates. Remove obsolete comments and unused code.

## 5. Reusability and abstraction

Reusability allows common functionality to be implemented once and used across multiple tests. Abstraction hides unnecessary implementation details behind a clear interface. Both should reduce complexity rather than introduce it.

### 5.1 Separation of responsibilities

Contributors **MUST** maintain a clear separation between test scenarios and supporting components.

- Test specifications communicate what is being tested and the expected outcome.
- Page objects manage browser interactions.
- API clients manage service requests.
- The database client manages data access.

Application interface changes should, wherever practical, require updates to the relevant supporting component rather than every test using it.

### 5.2 Page Object Model (POM)

Page objects represent application pages or reusable interface components. Contributors **SHOULD** use them to centralise element locators and common browser interactions.

**Discouraged when repeated across tests (illustrative)**

```typescript
await page.getByTestId('search-query').fill('pliers');
await page.getByTestId('search-submit').click();
```

**Recommended (illustrates use of the existing page-object method)**

```typescript
await productsPage.search('pliers');
```

The recommended approach describes the user action. If the interface changes, the implementation can be updated centrally.

[View ProductsPage](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/pages/ProductsPage.ts).

### 5.3 Reusable clients

Contributors **SHOULD** centralise application requests and connection management within reusable clients, retaining the information needed for scenario-specific verification.

**API client**

```typescript
async getProduct(productId: string): Promise<APIResponse> {
  return this.request.get(`/products/${productId}`);
}
```

Returning the response allows the test to verify the outcome rather than assume that every request has succeeded.

```typescript
const detailsResponse = await productsApi.getProduct(productId);
expectJsonResponse(detailsResponse);
```

[View ProductsApi](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/api/clients/ProductsApi.ts) · [View its use in the combined product details specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/products/details.spec.ts).

**Database client**

```typescript
async query<T>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return this.pool.query<T[]>(sql, params);
}
```

This centralises connection management and supports typed query results whilst allowing tests to define the data they need.

[View DatabaseClient](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/database/clients/DatabaseClient.ts).

### 5.4 Fixtures and dependency management

Fixtures provide the resources and starting conditions required by a test. Contributors **SHOULD** use them to centralise reusable setup and cleanup. Fixtures **MUST** manage the lifecycle of resources they create and use an appropriate scope.

| Fixture | Responsibility | Scope |
| --- | --- | --- |
| `apiRequest` | Create and dispose of an API request context. | Test |
| `temporaryCustomer` | Provision and remove a temporary customer. | Test |
| `databaseClient` | Manage a reusable database connection pool. | Worker |

A worker is a separate process responsible for executing tests. Worker-scoped resources can be reused within that process.

```typescript
export const test = mergeTests(authTest, databaseTest);
```

The combined fixture brings together existing authentication, API and database capabilities without duplicating their underlying implementations.

[View API fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/fixtures/api.fixture.ts) · [View authentication fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/fixtures/auth.fixture.ts) · [View database fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/fixtures/database.fixture.ts) · [View combined fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/fixtures/combined.fixture.ts).

See [ADR-004 — Composable fixtures and isolated test data](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-004-composable-fixtures-and-isolated-test-data.html) for the rationale behind reusable preparation and cleanup.

### 5.5 Shared helpers and assertions

Contributors **SHOULD** extract genuinely reusable validation and supporting logic into clearly named functions. Shared assertions must preserve meaningful validation and actionable failure information.

```typescript
export function expectJsonResponse(
  response: APIResponse,
  expectedStatus: number = 200,
): void {
  expect(response.status(), 'HTTP status code').toBe(expectedStatus);

  expect(
    response.headers()['content-type'],
    'Response content type',
  ).toContain('application/json');
}
```

This helper consistently verifies HTTP status and JSON content type whilst allowing callers to specify the expected status.

[View API assertions](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/api/assertions/api.assertions.ts).

### 5.6 Avoiding overengineering

Contributors **SHOULD** review existing components before creating new ones, avoid abstractions based on hypothetical future requirements, keep components focused and avoid unnecessary inheritance or layers of indirection. Keep scenario-specific behaviour in the relevant test where practical.

A small amount of duplication can be preferable to an unsuitable abstraction that makes code harder to understand or change.

## 6. Test isolation, data management and synchronisation

Reliable automation depends on predictable starting conditions, controlled data and appropriate handling of application behaviour.

### 6.1 Test isolation

Test isolation means ensuring that one test does not unintentionally influence another. Contributors **MUST** ensure tests can execute independently unless a dependency is explicitly required and justified.

Avoid relying on test order, data created by another test, shared mutable state, previous authentication sessions or completion of another scenario.

```typescript
fullyParallel: true,
```

The framework enables parallel execution when worker availability permits. Tests must manage their own prerequisites to avoid interference.

[View Playwright configuration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/playwright.config.ts).

### 6.2 Test data management

Contributors **SHOULD** create dedicated data for scenarios that modify application state and use controlled, known datasets for read-only validation. Data created specifically for a test **MUST** have an associated cleanup strategy.

**Practical example — temporary customer lifecycle**

1. Provision a customer with unique credentials.
2. Provide the customer to the individual test.
3. Attempt cleanup, including following a test failure.
4. Verify successful deletion through the API.

![Temporary customer lifecycle: provision unique data, execute independently, attempt cleanup whether the test passes or fails, and verify deletion through the API.](../assets/diagrams/temporary-customer-lifecycle.svg)

```typescript
const credentials: LoginRequest = {
  email: `automation.${randomUUID()}@example.com`,
  password: `Qa1!${randomUUID()}`,
};
```

Unique generated credentials reduce collisions during concurrent execution. Once the customer has been successfully provisioned and identified, a `finally` block ensures cleanup is attempted regardless of the test outcome, and the deletion response is validated. Cleanup failures must remain visible; successful deletion cannot be assumed.

[View authentication fixture](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/fixtures/auth.fixture.ts).

### 6.3 Environment and data protection

Contributors **MUST**:

- Execute against authorised environments.
- Keep sensitive credentials outside version-controlled source code.
- Use synthetic or appropriately anonymised test data.
- Avoid exposing sensitive information through reports, logs or diagnostic artefacts.
- Protect existing application data from unintended modification.

Environment-specific settings should be configurable rather than embedded throughout test specifications.

Direct database validation in this framework **MUST** remain read-only. Where application state needs to change, use supported UI or API operations. This is a coding standard rather than a restriction enforced by the generic database client. SQL queries containing variable values **MUST** use parameters rather than constructing SQL through string interpolation.

**Practical example — external configuration**

```typescript
const user = process.env.DB_USER;
const password = process.env.DB_PASSWORD;
```

[View database configuration](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/database/config/database.config.ts) · [View parameterised customer queries](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts).

### 6.4 Synchronisation and waiting strategies

Synchronisation ensures automation interacts with the application when the required conditions are met. Contributors **MUST** favour condition-based waiting over arbitrary delays when waiting for application behaviour.

**Discouraged (illustrative)**

```typescript
await page.waitForTimeout(3000);
```

This always waits three seconds, even if the application becomes ready sooner, and may still fail if it is slower.

**Recommended (framework example)**

```typescript
await expect(profilePage.emailInput)
  .toHaveValue(originalProfile.email);
```

This waits for the expected value within the configured assertion timeout. The framework checks profile field values before updating the form, reducing the risk of interactions before data has loaded.

[View profile specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts).

Fixed delays MAY be appropriate when timing is intentional, such as simulated user think time within a performance workload.

### 6.5 Handling inconsistent test behaviour

A flaky test produces inconsistent results under equivalent conditions. Contributors **MUST** investigate inconsistent behaviour rather than conceal it through fixed delays, excessive timeout increases, unjustified forced interactions, repeated execution until a test passes or weakened assertions.

Retries may help identify intermittent behaviour, but they are not a substitute for addressing the underlying cause.

## 7. Assertions, failure diagnostics and expected-failure safeguards

The value of automated testing depends on the accuracy and trustworthiness of its results.

### 7.1 Meaningful assertions

An assertion compares an observed outcome with an expected result. Contributors **MUST** verify the intended behaviour rather than simply confirm that an action completed.

Assertions **SHOULD** compare against independently established expected values, verify relevant business rules and application state, provide descriptive messages where useful and avoid dependencies on irrelevant implementation details.

**Discouraged (illustrative)**

```typescript
expect(rows).toBeDefined();
```

This checks that a query result exists, not whether any invalid records were found.

**Recommended (framework example)**

```typescript
expect(rows, 'Products with invalid names').toHaveLength(0);
```

This verifies that no records violating the query's product name validation criteria were found.

[View catalogue integrity specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/database/products/catalogue-integrity.spec.ts).

### 7.2 Actionable failure diagnostics

Contributors **SHOULD** provide sufficient context to help distinguish application defects, automation defects and environmental problems.

Useful evidence includes expected and actual values, test steps, assertion messages, screenshots, browser traces, relevant API responses, before-and-after application state and defect references. Sensitive values must not be exposed.

**Practical example — profile integrity.** The combined profile test attaches API and database evidence before asserting that the existing house number has been preserved. The following table illustrates the documented defect, rather than representing a new execution result:

| Verification layer | Before update | After update |
| --- | --- | --- |
| REST API | 10 | null |
| Database | 10 | null |

Both independent checks expose the loss of an existing customer attribute.

[View profile specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts).

### 7.3 Expected-failure management

An expected failure is a test failure associated with a documented and understood application defect. Known defects should remain under test so that changes in behaviour can be detected.

Contributors **MUST** ensure that expected failures:

- Reference a documented defect.
- Are applied only when the specific known failure condition is observed.
- Preserve the assertion for correct application behaviour.
- Do not accept unrelated assertion failures or execution errors.
- Remain distinguishable from conventional passes in reporting.
- Are reviewed when the underlying defect is resolved.

Use the dedicated `expectKnownFailure()` safeguard rather than an unprotected expected-failure annotation.

```typescript
await expectKnownFailure(
  updatedDatabaseProfile.house_number === null &&
    updatedProfile.address.house_number === null,
  KNOWN_DEFECT_URL,
  () => {
    expect(
      updatedDatabaseProfile.house_number,
      'Existing customer house number in the database',
    ).toBe(originalDatabaseProfile.house_number);
  },
);
```

The test continues to assert the correct behaviour — preserving the original house number — instead of changing its expected result to accommodate the defect. The known failure is applied only when both independent checks observe the documented data-loss condition.

[View implementation](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/combined/customer/profile.spec.ts) · [View defect #24](https://github.com/AndrewDobbinsQA/playwright-automation/issues/24).

[ADR-009 — Expected failure safeguards](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-009-expected-failure-safeguards.html) records why defect-specific failure verification is required.

### 7.4 Safeguard enforcement

Expected-failure callbacks **MUST** contain only the intended hard assertion. A hard assertion stops the current execution path when it fails; unrelated actions and checks must remain outside the callback.

The framework captures the intended assertion's failure signature (its error message and stack) and uses a dedicated reporter to verify the recorded error, issue reference and error count.

| Observed behaviour | Outcome |
| --- | --- |
| Identified defect fails exactly as expected. | Accepted expected failure. |
| Defect condition no longer applies and correct behaviour is verified. | Conventional pass. |
| Unrelated assertion or execution error. | Failure. |
| Additional teardown or cleanup error. | Failure. |
| Unexpected pass whilst annotated as an expected failure. | Failure. |

An accepted expected failure means the documented defect remains present. It does not mean that application behaviour is correct or that the associated risk has been approved for release.

[View safeguard helper](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/helpers/expected-failure.ts) · [View safeguard reporter](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/reporters/expected-failure.reporter.ts).

### 7.5 Validating the framework itself

Contributors **SHOULD** introduce dedicated regression coverage for critical framework components. Changes affecting expected-failure safeguards **MUST** be validated against the independent safeguard regression suite.

```bash
npm run test:framework
```

The suite verifies permitted and prohibited outcomes, including signature mismatches, unexpected passes, additional teardown errors and safeguard violations across retries.

[View framework regression specification](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/tests/framework/expected-failure.spec.ts).

## 8. Local and continuous integration validation

Local execution provides immediate feedback during development, whilst continuous integration (CI) provides independent, repeatable validation within a managed environment.

### 8.1 Local validation

Contributors **MUST** validate changes before submitting them for review. Validation should be proportionate to the scope and potential impact.

| Change | Recommended validation |
| --- | --- |
| Individual test | Execute the affected scenario and related coverage. |
| Page object | Execute dependent tests. |
| API or database client | Validate affected operations and dependent scenarios. |
| Shared fixture or helper | Execute affected suites and relevant framework regression tests. |
| Expected-failure safeguard | Execute the independent safeguard regression suite. |
| Performance workload | Validate workload, response checks and configured thresholds. |

Consider indirect dependencies rather than only the files that have changed.

**Practical example — targeted API validation**

```bash
npx tsc --noEmit
npx playwright test tests/api/products/search.spec.ts --project=api
```

[View README execution guidance](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/README.md).

### 8.2 Continuous integration

Contributors **MUST** ensure applicable CI checks achieve their intended outcomes before changes are merged.

**Practical example — Playwright regression workflow**

The workflow runs on pull requests targeting main and pushes to main:

1. Prepare the pinned application revision, Docker services and seeded data.
2. Perform TypeScript type checking.
3. Run framework regression tests.
4. Verify database connectivity and install browser engines.
5. Execute standalone UI, API, database and combined regression projects.
6. Publish the execution report when the workflow has not been cancelled.

[View Playwright regression workflow](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/.github/workflows/playwright.yml).

### 8.3 Reproducible execution

Contributors **SHOULD** use controlled application versions, consistent dependency management and documented environment configuration. Execution evidence should record sufficient context to support reproduction and comparison:

- Test framework and application revision or version.
- Execution environment, browser and platform where applicable.
- Selected scenarios and execution date.

Consider differences in scope or environment when comparing results.

The performance workflow records repository and application commits, runtime versions and runner environment alongside Grafana k6 results.

[View performance workflow](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/.github/workflows/performance.yml).

### 8.4 Performance and cloud execution

Independent performance testing and cloud browser validation should be performed where relevant to the risks and scope of a change.

| Capability | Validation expectations |
| --- | --- |
| API performance | Controlled workloads, meaningful response checks, explicit thresholds and recorded results. |
| Cloud browser execution | Deliberate scenario, browser and platform selection based on coverage requirements. |

Performance thresholds **MUST NOT** be relaxed simply to obtain a successful execution. An adjustment must have a documented engineering rationale. Where appropriate, separate warm-up from measured workload results. Cloud execution should provide additional confidence without unnecessary duplication or resource consumption.

[View catalogue performance workload](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/performance/tests/api/catalogue-browsing.ts) · [View BrowserStack workflow](https://github.com/AndrewDobbinsQA/playwright-automation/blob/9abeedb13db81e0cbd225d1be28cd0baa569910c/.github/workflows/browserstack.yml).

### 8.5 Reviewing outcomes

Contributors **MUST** review relevant results rather than rely solely on an overall workflow status. Results should distinguish conventional passes, accepted expected failures, unexpected failures, flaky outcomes and skipped or unexecuted scenarios.

Communicate validation limitations clearly. A successful run must not be presented as evidence for scenarios or environments that were not tested. Detailed execution instructions and results interpretation guidance should be maintained separately to support technical and non-technical users.

[ADR-011 — Standardised execution evidence](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-011-standardised-execution-evidence.html) describes how the framework preserves execution provenance, verified outcomes and evidence completeness independently of workflow status.

### 8.6 Contributor validation checklist

Before submitting automation changes for review:

- Relevant type checks completed.
- Affected scenarios validated.
- Shared component dependencies considered.
- Appropriate regression coverage executed.
- Failures and inconsistent outcomes investigated.
- Expected failures linked to documented defects.
- Execution evidence and limitations communicated.
- Relevant documentation updated.

Use [ENG-002, section 8](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html#8-author-and-reviewer-checklists) for the complementary author and reviewer checklists when preparing a pull request. For contributions involving AI assistance, also refer to [ENG-004, section 9](https://andrewdobbinsqa.github.io/playwright-automation/standards/responsible-ai-development-guidelines.html#9-ai-assisted-contribution-validation-checklist).
