# Responsible AI-assisted development guidelines

| Document information | |
| --- | --- |
| Document reference | ENG-004 |
| Version | 1.1 |
| Status | Published |
| Author and maintainer | Andrew Dobbins |
| Review date | 1 January 2027 |
| Audience | Automation contributors and reviewers |
| Category | Engineering standards |
| Summary | Guidance for responsible, transparent and accountable AI-assisted development. |

This document complements [ENG-001 — Automation coding standards and best practices](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html), [ENG-002 — Pull request review guidelines](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html) and [ENG-003 — Contributor onboarding guide](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html). It uses the MUST, MUST NOT, SHOULD and MAY conventions defined in ENG-001. Practical examples illustrate how AI assistance could be used within the framework; they are not claims about historical AI usage or actual execution outcomes.

Version 1.1 adds architecture decision cross-references to complement the existing validation and failure integrity guidance. Existing engineering expectations remain unchanged.

## Contents

- [1. Purpose and scope](#1-purpose-and-scope)
- [2. Core principles](#2-core-principles)
- [3. Appropriate use of AI](#3-appropriate-use-of-ai)
- [4. Reviewing AI-assisted contributions](#4-reviewing-ai-assisted-contributions)
- [5. Test design and validation](#5-test-design-and-validation)
- [6. Security and confidentiality](#6-security-and-confidentiality)
- [7. Transparency and traceability](#7-transparency-and-traceability)
- [8. Contributor development](#8-contributor-development)
- [9. AI-assisted contribution validation checklist](#9-ai-assisted-contribution-validation-checklist)

## 1. Purpose and scope

AI-assisted development tools can support technical investigation, test design, implementation, review, documentation and contributor learning. Used responsibly, they can reduce repetitive work, provide alternative perspectives and help contributors explore unfamiliar technologies.

These guidelines aim to realise those benefits while maintaining engineering quality, technical understanding, security and human accountability.

They apply to AI assistance throughout the automation development lifecycle, including code suggestions, conversational guidance, generated tests, configuration changes, commands, documentation and analysis of execution results. They are not specific to a particular AI tool or provider.

The use of AI is optional. Contributors remain accountable for the changes they introduce and the evidence they communicate, regardless of how those changes were produced. AI assistance does not replace engineering judgement, appropriate review or independent validation.

## 2. Core principles

| Principle | Expectation |
| --- | --- |
| Human ownership | The contributor accepts responsibility for the implementation, its behaviour and its impact. |
| Engineering judgement | Suggestions are evaluated against requirements, risks and existing standards rather than accepted automatically. |
| Technical understanding | Contributors understand the changes they introduce sufficiently to explain, maintain and investigate them. |
| Independent verification | Claims and proposed solutions are validated against appropriate sources and actual execution evidence. |
| Transparency | Significant assistance, engineering decisions and known limitations are communicated proportionately. |
| Proportionate use | AI is used where it provides meaningful value without introducing unnecessary complexity or risk. |
| Continuous learning | AI supports knowledge acquisition, knowledge sharing and the development of increasingly capable contributors. |

**AI accelerates engineering; it does not transfer engineering accountability.**

## 3. Appropriate use of AI

### 3.1 Appropriate applications

AI may be used throughout development, provided the contributor retains ownership and validates its output.

| Application | Example of useful assistance |
| --- | --- |
| Requirements analysis | Identify ambiguities, assumptions, missing scenarios or questions for refinement. |
| Test design | Explore boundary conditions, negative scenarios and risk-based testing-layer selection. |
| Technical investigation | Suggest possible explanations for an error and ways to collect evidence. |
| Implementation | Propose a Playwright test, TypeScript utility or SQL query for assessment and adaptation. |
| Refactoring | Identify duplicated logic and opportunities to reuse existing framework components. |
| Code review | Identify potential defects, maintenance concerns and gaps in validation before requesting review. |
| Results interpretation | Help explain failure messages, traces or performance observations without replacing the original evidence. |
| Documentation | Improve structure, clarity, consistency and learning materials. |
| Contributor development | Explain unfamiliar concepts, suggest exercises and help contributors navigate the framework. |

The usefulness of a suggestion depends on the problem being solved, the quality of the supplied context and the contributor's ability to assess the response.

### 3.2 Inappropriate applications

| Inappropriate use | Concern |
| --- | --- |
| Submitting code that the contributor does not understand | Undermines ownership, debugging and long-term maintainability. |
| Accepting generated assertions without assessing the requirement | May create passing tests that do not verify meaningful behaviour. |
| Weakening tests or suppressing failures to obtain a successful result | Compromises the integrity of execution evidence. |
| Introducing unnecessary abstractions or dependencies | Increases maintenance burden without demonstrated value. |
| Presenting hypothetical or unexecuted results as actual evidence | Misrepresents coverage and release confidence. |
| Sharing sensitive material with an unauthorised service | May expose confidential information, credentials or intellectual property. |
| Delegating review, approval or release decisions entirely to AI | Removes the human accountability required for engineering decisions. |

Contributors **MUST NOT** treat an AI response as proof of correctness or completion.

### 3.3 Responsible AI-assisted engineering lifecycle

Begin with a defined engineering problem rather than a request to generate a solution without context. Each stage supports a deliberate transition from exploration to an owned, verified contribution.

![Responsible AI-assisted engineering lifecycle: define the problem, assess suitability, explore solutions, understand and challenge, validate independently, take ownership.](../assets/diagrams/ai-assisted-engineering-lifecycle.svg)

The stages are iterative. If validation reveals an incorrect assumption, return to the relevant stage and reassess the approach rather than trying to force the proposed solution to work.

### 3.4 Practical example — investigating product search behaviour

When search results do not match expectations, AI can help formulate hypotheses about search terms, filtering, pagination, response data or browser presentation.

A contributor could:

1. Establish the intended matching behaviour from the requirement and known test data.
2. Ask for possible causes and relevant evidence to collect.
3. Inspect the actual implementation and compare UI observations with REST API responses.
4. Where appropriate, use authorised read-only database queries to investigate the underlying records.
5. Reproduce the behaviour, challenge alternative explanations and assess affected scenarios.
6. Record the verified findings and relevant evidence in the associated issue or defect report.

AI may help identify useful questions, but it cannot establish the root cause merely by proposing a plausible explanation. An unconfirmed hypothesis should be labelled as such.

## 4. Reviewing AI-assisted contributions

### 4.1 Consistent engineering standards

AI-assisted changes are subject to the same engineering and review expectations as manually developed changes. [ENG-001](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) defines the framework's technical standards; [ENG-002](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html) establishes proportionate validation, constructive feedback and merge readiness expectations.

The source of a change neither improves nor reduces its quality by itself.

### 4.2 Understanding generated code

Before submitting generated or substantially AI-adapted code, contributors **MUST** understand:

- The purpose of the change and the requirements it addresses.
- Its intended behaviour, inputs, outputs and assumptions.
- The dependencies and existing components it uses.
- How it handles errors, unexpected outcomes and cleanup.
- Its potential impact on other tests, execution environments and framework responsibilities.
- How to diagnose and maintain the implementation.

This does not require memorising every library implementation or writing every line manually. It requires sufficient understanding to explain the change, assess its suitability and take responsibility for it.

### 4.3 Evaluating generated solutions

| Consideration | Review question |
| --- | --- |
| Correctness | Does the implementation satisfy the actual requirement? |
| Simplicity | Is this the simplest sufficient solution? |
| Reusability | Does it appropriately reuse fixtures, page objects, clients and utilities? |
| Maintainability | Can another contributor understand and safely adapt it? |
| Reliability | Does it preserve test isolation, synchronisation and meaningful failure handling? |
| Compatibility | Does it fit the framework's existing architecture, supported versions and execution environments? |
| Testability | Can its intended and unintended behaviour be assessed through appropriate validation? |

Generated solutions should be adapted to the existing framework rather than allowing isolated suggestions to determine its architecture.

### 4.4 Practical example — avoiding duplicated automation logic

An AI-generated UI test might attempt to provision a customer, authenticate, define selectors and perform assertions entirely within an individual test. It could appear functional while duplicating established responsibilities.

A framework-aligned implementation instead considers the existing authentication fixtures, page objects and reusable assertion helpers before introducing new logic.

![Comparing isolated generated automation with a framework-aligned contribution: identify duplicated setup, selectors and assertions; reuse established fixtures, page objects and appropriate shared assertions.](../assets/diagrams/ai-assisted-code-review.svg)

This is an illustration of design considerations, not a requirement to abstract every assertion. Reuse should simplify maintenance and preserve the readability of each test, as explained in [ENG-001, section 5](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#5-reusability-and-abstraction).

### 4.5 AI-assisted review

AI can be useful during structured self-review, for example by identifying possible defects, suggesting affected scenarios or challenging assumptions. Review findings **MUST** be assessed rather than applied automatically.

An AI review is neither independent peer approval nor evidence that the change works. Where independent human review is required, it remains necessary. The responsible maintainer retains accountability for merge decisions. A passing CI run alone is not a substitute for that assessment.

## 5. Test design and validation

### 5.1 Requirements-led test design

AI can generate numerous tests quickly, but increasing the number of tests does not necessarily increase confidence. Contributors should identify the requirement, the risk associated with failure and the simplest sufficient testing approach before considering implementation.

Generated scenarios should be assessed against [ENG-001, section 3](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#3-risk-based-test-design-and-testing-layer-selection). Avoid duplicating tests across execution layers unless the additional evidence addresses a meaningful risk.

### 5.2 Assertion quality

Assertions should verify the expected behaviour rather than merely demonstrate that an action occurred.

| Scenario | Limited assertion | More meaningful validation |
| --- | --- | --- |
| REST API response | HTTP status is 200. | Verify the status, required response structure and relevant returned data. |
| Product search | At least one result is returned. | Verify results against the intended matching criteria and known test data, including relevant empty-result cases. |
| Customer profile update | A success message is displayed. | Verify changed attributes persist and relevant unrelated attributes remain unchanged; use additional layers where the risk warrants it. |
| API performance | The workload finishes. | Assess error rates and response-time measurements against documented thresholds for the defined workload. |

These examples demonstrate the distinction between evidence of execution and evidence that a requirement has been satisfied.

### 5.3 Challenging assumptions and existing behaviour

AI may infer expected behaviour from the current implementation, an existing test or incomplete documentation. None of these sources should be assumed to resolve a disagreement about the requirement on its own.

If a proposed assertion conflicts with the intended behaviour or observed results, investigate the discrepancy and seek clarification where required. Document unresolved inconsistencies instead of changing the test solely to accommodate the application's current behaviour.

### 5.4 Accurate and reproducible execution evidence

Generated code, proposed commands and predicted results are not evidence of execution. Contributors should distinguish each stage of the evidence lifecycle.

![Execution evidence lifecycle: proposed, implemented, executed, verified and communicated.](../assets/diagrams/ai-assisted-evidence-lifecycle.svg)

| Stage | Evidence and status |
| --- | --- |
| Proposed | A suggested approach or change; not yet implemented. |
| Implemented | An identifiable code revision; execution has not necessarily occurred. |
| Executed | Actual execution results associated with the revision, selected scenarios and environment. |
| Verified | Results and relevant diagnostics assessed against the intended outcome, including failures and limitations. |
| Communicated | Accurate findings, scope and known limitations recorded with references to available evidence. |

A verified outcome is not necessarily a pass; it may establish a reproducible failure or a limitation requiring further investigation.

Where appropriate, record the commit or revision, relevant environment and configuration, command or workflow run, executed scope and available reports or diagnostics. Protect sensitive information when retaining or sharing this evidence.

If a contributor cannot execute part of the validation, it **MUST** be described as unexecuted rather than implicitly passed. AI-generated summaries should be checked against the underlying evidence before publication.

See [ADR-011 — Standardised execution evidence](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-011-standardised-execution-evidence.html) for the framework's evidence model, provenance and publication safeguards.

### 5.5 Preserving failure integrity

AI suggestions **MUST NOT** be used to conceal unexpected outcomes or manufacture passing results. In particular, do not:

- Remove or weaken a meaningful assertion solely to obtain a pass.
- Suppress an exception or failure that should be visible.
- Repeatedly rerun a failing scenario without investigating the inconsistency.
- Introduce unjustified skips, fixed waits or relaxed performance thresholds.
- Misuse expected-failure mechanisms as a workaround for an unresolved or undocumented defect.

Expected failures must follow the safeguards in [ENG-001, section 7](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#7-assertions-failure-diagnostics-and-expected-failure-safeguards). Unexpected failures, flaky outcomes and unexecuted scenarios must remain visible. [ADR-009 — Expected failure safeguards](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-009-expected-failure-safeguards.html) records the rationale for verifying the intended failure rather than accepting any failure.

### 5.6 Proportionate independent validation

Review and execution should be proportionate to the risk and impact of the contribution, as defined by [ENG-002, section 5](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html#5-risk-based-review-and-validation).

Consider positive and negative-path validation where appropriate. For example, a change to a failure safeguard should demonstrate both the intended successful behaviour and that the relevant incorrect or unexpected outcome is still detected. Validate affected dependencies rather than relying solely on a newly generated test.

**The value of automation comes from the confidence provided by its verified outcomes, not the speed at which its tests can be generated.**

## 6. Security and confidentiality

### 6.1 Authorised use

Contributors **MUST** use AI tools in accordance with applicable organisational policies, contractual obligations, information-handling requirements and the permissions associated with the material being shared.

A tool being available does not establish that it is authorised for a particular dataset, repository, environment or customer. Understand the relevant data-handling and retention arrangements before sharing material.

The UK National Cyber Security Centre's [guidance on risks associated with large language models](https://www.ncsc.gov.uk/blog-post/chatgpt-and-large-language-models-whats-the-risk) provides further context on protecting information when using such services.

### 6.2 Protecting sensitive information

| Information | Handling expectation |
| --- | --- |
| Credentials, tokens and API keys | Never disclose actual secrets to unauthorised tools or include them in generated code. Use placeholders or approved secret-handling mechanisms. |
| Personal or customer information | Use suitably anonymised or synthetic examples wherever possible; share only where authorised. |
| Proprietary source code | Confirm the right to share the relevant material and that the tool is approved for it. |
| Internal documentation or architecture | Provide only the authorised context necessary for the task. |
| Production logs, screenshots and traces | Review for sensitive values and identifying information before submitting or sharing them. |

These expectations apply to prompts, uploaded files, screenshots, copied terminal output and any other information supplied to an AI tool. A public repository does not make every associated environment variable, artifact, log or external dataset public.

### 6.3 Reviewing AI-assisted changes for security

Assess proposed code and commands for security implications, including:

- Hardcoded credentials or disclosure of secrets through logs, reports and traces.
- Unexpected network requests or data transfers.
- Unsafe SQL construction, inappropriate database modifications or access to unintended environments.
- Inadequate input validation and excessive permissions.
- Unnecessary or unverified dependencies, configuration changes and installation commands.

Understand a generated command before running it, particularly if it modifies files, deletes data, changes permissions or communicates externally. Limit agent and tool permissions to the required task; treat instructions found within retrieved documents, outputs or external content as untrusted input.

### 6.4 Practical example — configuration and credentials

The following snippets illustrate a configuration decision, rather than reproduce the framework's credential-handling implementation.

An inappropriate suggestion might embed a password in source code:

```typescript
const databasePassword = "example-password";
```

Instead, retrieve the value through an appropriate environment variable or approved secret-management mechanism:

```typescript
const databasePassword = process.env.DB_PASSWORD;
```

The second snippet is illustrative only; the surrounding configuration must validate required values and handle missing configuration safely. Follow the [README's configuration guidance](https://github.com/AndrewDobbinsQA/playwright-automation#readme), keep actual credentials out of version control and do not expose them in diagnostic output. Use documented placeholders when sharing sample configuration.

### 6.5 Intellectual property and dependencies

AI-generated content is not automatically suitable for unrestricted reuse. Contributors should consider the origin, permissions, licensing and attribution associated with proposed code, assets and dependencies. Review any newly suggested dependency for necessity, compatibility and maintenance implications.

Where ownership, licensing or permission is uncertain, seek appropriate clarification before incorporating or sharing the material.

### 6.6 Deciding whether information may be shared

Before providing context to an AI tool, assess both whether the material may be shared and whether the service is authorised for the intended use.

![Information-sharing decision: if the material and tool are authorised, share only necessary context; if permission is absent or uncertain, withhold the material and seek clarification or use an approved alternative.](../assets/diagrams/ai-information-sharing.svg)

Minimise the information provided even when sharing is authorised. An approved alternative may be a synthetic example, a redacted excerpt or an approved internal service. It is the contributor's responsibility to confirm that this alternative is suitable.

## 7. Transparency and traceability

### 7.1 Proportionate disclosure

Transparency supports meaningful review, reproducibility and shared ownership. Contributors should describe significant AI assistance where it materially influences the implementation, design, investigation, validation approach or conclusions.

Routine spelling corrections, incidental explanations or exploratory prompts do not generally require individual disclosure in this project. Applicable organisational disclosure requirements take precedence.

The objective is to communicate the information that helps another contributor understand and review the change, rather than to maintain an exhaustive catalogue of every AI interaction.

### 7.2 Communicating material assistance

Where relevant, explain:

- The problem addressed and how AI contributed to the approach.
- Material implementation or design decisions and why they were adopted.
- How generated suggestions were assessed, adapted and validated.
- The evidence available and any known uncertainty or limitations.

Distinguish assistance from actual verification. Technical decisions, including architecture decisions where appropriate, should be recorded with their rationale; a conversation transcript is not a substitute for that record. Refer to the [architecture decision guidance](https://andrewdobbinsqa.github.io/playwright-automation/architecture/#recording-architecture-decisions) for significant architectural decisions.

### 7.3 Traceability of AI-assisted contributions

Use the existing issue and pull request workflow rather than introduce a separate AI-specific approval process.

1. Link the change to the issue, requirement or acceptance criteria.
2. Record significant decisions and their reasoning.
3. Associate the implemented change with an identifiable revision.
4. Provide the relevant execution evidence and validation limitations.
5. Respond to review findings and record the final outcomes.

This extends the traceability and review practices described in [ENG-002, section 4](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html#4-pull-request-preparation-and-traceability). Retain the decisions and evidence needed for the engineering record, without unnecessarily retaining or publishing raw prompts or private conversation histories.

### 7.4 Accurate communication of outcomes

The following statements are illustrative. Use the more specific wording only when the described actions have actually occurred.

| Avoid | Prefer |
| --- | --- |
| AI identified the root cause. | AI suggested a possible cause, which was subsequently investigated and confirmed through the recorded evidence. |
| AI tested the implementation. | The relevant scenarios were executed in the stated environment and their actual results were reviewed. |
| AI confirmed the change was ready to merge. | AI-assisted self-review identified potential concerns; the responsible maintainer assessed the changes, validation evidence and merge requirements. |
| All tests passed, based on a suggested implementation. | The implementation is ready for execution; results have not yet been established. |

Where investigation is incomplete, retain that uncertainty in the description. Do not imply human review or execution occurred when it did not.

## 8. Contributor development

### 8.1 AI as a learning resource

Contributors may use AI to explore unfamiliar concepts, understand an error, navigate the framework or compare possible approaches before implementing a change. This can make automation more accessible to individuals with different levels of technical experience.

Use these explanations alongside the actual framework, its execution evidence and appropriate documentation. [ENG-003](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html) provides a practical progression from initial test execution to confident contribution.

### 8.2 Active learning rather than passive acceptance

| Passive use | Active learning |
| --- | --- |
| Request a complete implementation and accept it unchanged. | Understand the problem, explore the suggested approach and adapt it where required. |
| Copy a command without understanding its purpose. | Identify what it does, its prerequisites and potential effects before executing it. |
| Accept an explanation of a failure without checking it. | Compare the explanation with the actual error, diagnostics and implementation. |
| Repeatedly request a solution to the same problem. | Retain the useful concepts, apply them in another scenario and share the learning where appropriate. |

Active learning does not require contributors to avoid AI or implement everything manually. It encourages them to develop the knowledge and judgement needed to evaluate and maintain the work.

### 8.3 Progressive contributor independence

As contributors develop confidence, encourage them to progress from exploring concepts to assessing solutions independently and sharing their understanding.

![Progressive contributor independence: explore, understand, apply, evaluate and share.](../assets/diagrams/ai-assisted-contributor-development.svg)

Independence does not mean working without assistance. It means being able to make informed decisions, identify limitations and know when to seek further guidance.

### 8.4 Supporting others and retaining knowledge

Experienced contributors can use AI to help prepare learning materials, alternative explanations, practical exercises and documentation. Adapt these resources to the learner's needs rather than expecting a uniform level of prior experience.

Encourage questions and constructive feedback during onboarding and review. Recurring difficulties may identify opportunities to improve the documentation, framework abstractions or contributor training.

### 8.5 Practical example — developing database validation skills

A contributor unfamiliar with SQL could use AI to explain tables, relationships and the purpose of independent persistence validation before exploring the Toolshop database.

A progressive exercise might involve:

1. Learn how the relevant tables and identifiers relate to the requirement.
2. Review an example of a parameterised, read-only query and understand its inputs.
3. Use the existing database configuration and a suitable authorised development environment to retrieve known records.
4. Compare the returned data with the requirement and, where appropriate, with corresponding API or UI observations.
5. Explain the query, its expected result, its limitations and how the validation would detect an incorrect outcome.

The objective is for the contributor to understand and apply the concept, not simply obtain a generated SQL statement. Refer to [ENG-003, section 6](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html#6-navigating-the-framework) for guidance on navigating the existing components.

**AI should help contributors become more capable, rather than more dependent.**

## 9. AI-assisted contribution validation checklist

Before submitting an AI-assisted contribution for review, contributors should confirm that:

| Area | Validation expectation |
| --- | --- |
| Purpose | The requirements and intended outcome are understood. |
| Ownership | The contributor understands and accepts responsibility for the implementation. |
| Engineering standards | Applicable ENG-001 guidance has been followed. |
| Maintainability | Existing components are reused where appropriate, and unnecessary complexity is avoided. |
| Test effectiveness | Assertions verify meaningful expected behaviour. |
| Execution evidence | Relevant tests have been executed and their outcomes reviewed. |
| Failure integrity | Unexpected failures and limitations remain visible. |
| Security | Sensitive information, credentials and proprietary material are protected. |
| Transparency | Significant AI assistance, decisions and limitations are communicated appropriately. |
| Review readiness | Applicable ENG-002 requirements are satisfied. |
| Knowledge sharing | Relevant documentation is maintained and learning opportunities are considered. |

Use this checklist alongside the relevant validation and review checklists in [ENG-001, section 8.6](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#86-contributor-validation-checklist) and [ENG-002, section 8](https://andrewdobbinsqa.github.io/playwright-automation/standards/pull-request-review-guidelines.html#8-author-and-reviewer-checklists).

**AI accelerates engineering; it does not transfer engineering accountability.**
