# Pull request review guidelines

| Document information | |
| --- | --- |
| Document reference | ENG-002 |
| Version | 1.2 |
| Status | Published |
| Author and maintainer | Andrew Dobbins |
| Review date | 1 January 2027 |
| Audience | Automation contributors and reviewers |
| Category | Engineering standards |
| Summary | Guidance for effective, constructive and risk-based peer review. |

This document complements [ENG-001 — Automation coding standards and best practices](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html) and uses the same MUST, MUST NOT, SHOULD and MAY conventions. Examples reference completed pull requests from the framework; sample review comments are illustrative rather than records of actual peer feedback.

New contributors can work through the practical contribution exercise and guidance on participating in peer review in [ENG-003, section 7](https://andrewdobbinsqa.github.io/playwright-automation/standards/contributor-onboarding-guide.html#7-making-your-first-contribution).

Version 1.2 adds architecture decision cross-references and clarifies the distinction between merge readiness and application release readiness. Existing review expectations remain unchanged.

## Contents

- [1. Purpose and scope](#1-purpose-and-scope)
- [2. Principles of effective peer review](#2-principles-of-effective-peer-review)
- [3. Author and reviewer responsibilities](#3-author-and-reviewer-responsibilities)
- [4. Pull request preparation and traceability](#4-pull-request-preparation-and-traceability)
- [5. Risk-based review and validation](#5-risk-based-review-and-validation)
- [6. Constructive feedback and contributor development](#6-constructive-feedback-and-contributor-development)
- [7. Review outcomes and merge readiness](#7-review-outcomes-and-merge-readiness)
- [8. Author and reviewer checklists](#8-author-and-reviewer-checklists)

## 1. Purpose and scope

These guidelines establish a consistent approach to reviewing changes to the automation framework, supporting technical quality, shared ownership and continuous contributor development.

Pull request reviews provide an opportunity to identify defects, challenge assumptions, assess maintainability and share knowledge before changes are introduced into the main codebase.

These guidelines apply to test specifications, reusable framework components, configuration, execution workflows and documentation. They complement the engineering practices defined in ENG-001.

In collaborative environments, independent peer review should be encouraged. Within an individually maintained project, structured self-review provides a valuable quality control but **MUST NOT** be presented as independent approval.

## 2. Principles of effective peer review

### 2.1 Quality over approval

A review should establish confidence in the proposed changes rather than simply satisfy an approval requirement. A successful CI execution supports this assessment but does not replace engineering judgement.

### 2.2 Proportionate scrutiny

Review depth should reflect the potential impact and risk of a change. Changes to shared fixtures, authentication, assertions or expected-failure safeguards may require broader investigation than isolated documentation amendments.

### 2.3 Review the change, not the individual

Feedback should focus on the implementation, its behaviour and its alignment with agreed standards. Comments should remain respectful, specific and constructive.

### 2.4 Shared ownership

Reviewers and authors share responsibility for maintaining engineering quality. Reviews should reduce knowledge silos and encourage contributors to understand areas of the framework beyond their immediate changes.

### 2.5 Evidence over assumptions

Review decisions should be supported by relevant execution results, observations and engineering reasoning. Unverified assumptions and validation limitations should be communicated openly.

### 2.6 Continuous improvement

Reviews should provide opportunities to share knowledge, explain alternative approaches and identify improvements to existing engineering standards. Established practices may be challenged constructively where a better approach can be demonstrated.

## 3. Author and reviewer responsibilities

### 3.1 Pull request author

The author is responsible for presenting a change that can be understood, reviewed and validated by another contributor.

Authors **MUST**:

- Understand the purpose and intended behaviour of their changes.
- Follow the applicable engineering standards.
- Perform appropriate local validation before requesting review.
- Review their own changes and remove unintended modifications.
- Communicate execution evidence, known limitations and associated risks.
- Respond constructively to review feedback.

Authors **SHOULD** seek guidance early when uncertain about an implementation decision, rather than waiting until the review stage.

### 3.2 Pull request reviewer

The reviewer is responsible for independently assessing the proposed changes and providing meaningful feedback.

Reviewers **SHOULD**:

- Understand the associated requirements and acceptance criteria.
- Assess correctness, test coverage, reliability and maintainability.
- Consider the wider impact on dependent framework components.
- Review relevant validation evidence and investigate inconsistencies.
- Explain the reasoning behind requested changes.
- Acknowledge effective implementations and share useful knowledge.

Reviewers **MUST NOT** approve changes solely because the automated checks have passed. For guidance on assessing AI-assisted contributions and distinguishing AI review from independent peer approval, refer to [ENG-004, section 4](https://andrewdobbinsqa.github.io/playwright-automation/standards/responsible-ai-development-guidelines.html#4-reviewing-ai-assisted-contributions).

### 3.3 Maintainer

The maintainer is responsible for supporting consistent application of engineering standards, resolving unresolved review concerns and ensuring that agreed exceptions are appropriately documented.

The maintainer should also identify recurring review findings that may benefit from improved documentation, reusable components or contributor guidance.

## 4. Pull request preparation and traceability

The following lifecycle connects the preparation, review and merge stages. Feedback may require further review before a change is ready to merge; post-merge verification remains a separate responsibility.

![Pull request lifecycle: prepare the change, review and validate, resolve findings and re-review as necessary, merge only when ready, then verify the delivered change.](../assets/diagrams/pull-request-lifecycle.svg)

### 4.1 Manageable scope

Pull requests **SHOULD** address a clearly defined objective and avoid unrelated changes.

Smaller, focused changes are generally easier to review, validate and maintain. Where a larger change is necessary, its purpose and implementation should be organised clearly.

Unnecessary formatting changes should be avoided where they obscure substantive modifications.

### 4.2 Issue-driven development

Pull requests **SHOULD** reference the associated issue or work item, providing traceability between requirements, implementation, validation and delivery.

Acceptance criteria should establish the expected outcome and provide a reference point for reviewers. Criteria should only be marked as completed when supported by appropriate verification. For architectural changes, refer to the [architecture decision guidance](https://andrewdobbinsqa.github.io/playwright-automation/architecture/#recording-architecture-decisions) when establishing traceability between the issue, decision and implementation.

### 4.3 Pull request descriptions

A useful pull request description should allow a reviewer to understand the change without needing to reconstruct its development history.

| Section | Purpose |
| --- | --- |
| Summary | Explain what is changing and why. |
| Changes | Identify the principal implementation changes. |
| Validation | Describe completed verification and supporting evidence. |
| Scope | Clarify boundaries, limitations and exclusions. |
| Issue reference | Connect the implementation to the original requirement. |

### 4.4 Review readiness

Before requesting review, authors **MUST** inspect the proposed changes, verify relevant validation results and identify any remaining work or known limitations.

Draft pull requests **MAY** be used to obtain early feedback on incomplete implementations. They should not imply that the proposed changes are ready to merge.

### 4.5 Practical example — documentation hub

[Pull request #71 — Introduce engineering documentation hub](https://github.com/AndrewDobbinsQA/playwright-automation/pull/71) demonstrates a structured pull request description.

The pull request documents the objective, implementation changes, validation activities and scope, alongside its closing reference to issue #70.

By explicitly identifying the changes as documentation, portfolio presentation and publishing tooling, it establishes the boundaries of the review and supports proportionate regression validation.

## 5. Risk-based review and validation

### 5.1 Assessing change impact

The depth of a review **SHOULD** be proportionate to the risk associated with the proposed changes.

Risk should be assessed by considering:

- The importance of the application behaviour being verified.
- The number of dependent tests and framework components.
- Potential effects on test reliability and result accuracy.
- Changes to data management, security or execution environments.
- The likelihood of introducing unintended behaviour.

The number of changed files or lines of code alone does not determine risk.

### 5.2 Selecting appropriate validation

Authors and reviewers **SHOULD** agree on validation activities that provide sufficient confidence in the proposed changes.

| Change | Potential risk | Appropriate validation |
| --- | --- | --- |
| Documentation amendment | Low | Content, links and presentation review |
| Individual test scenario | Low to medium | Affected scenario and relevant related coverage |
| Shared page object | Medium | Execution of dependent UI scenarios |
| Shared authentication or database fixture | Medium to high | Dependent scenarios, isolation and resource cleanup |
| Assertion or expected-failure safeguard | High | Controlled positive and negative-path validation |
| CI workflow | High | Successful execution, failure propagation and evidence retention |

These classifications are illustrative. The appropriate level of validation depends on the context and potential consequences of the change.

The visual guide below illustrates how the scope of validation can broaden as a change affects more of the framework or the trustworthiness of its results. It is not a fixed risk classification.

![Proportionate review validation: focused changes require affected-scope verification, shared components require consideration of dependent scenarios, and changes to safeguards or infrastructure call for controlled success and failure validation. Scope follows risk rather than the size of the diff.](../assets/diagrams/proportionate-review-validation.svg)

For the underlying implementation and validation expectations, see [ENG-001, section 8](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#8-local-and-continuous-integration-validation).

### 5.3 Reviewing automation code

Reviewers **SHOULD** use ENG-001 as the reference for assessing technical implementation.

The review should establish whether:

- Coverage addresses meaningful application risks.
- The appropriate testing layer has been selected.
- Assertions verify the intended behaviour.
- Tests remain isolated and repeatable.
- Shared components are reused appropriately.
- Failures provide actionable diagnostic information.
- Sensitive data and credentials are handled appropriately.

Reviewers should consider whether the test would correctly identify defective behaviour, rather than assessing only whether it passes.

### 5.4 Reviewing execution evidence

Execution evidence **MUST** accurately represent the validation performed.

Authors should identify relevant environments, execution scope, results and known limitations. Where available, reviewers should use reports, logs, traces and workflow references to investigate unexpected or inconsistent results.

A passing execution does not establish confidence in scenarios that were excluded, skipped or not executed.

**Practical example — execution limitations.**

[Pull request #44 — Combined UI, API and database validation](https://github.com/AndrewDobbinsQA/playwright-automation/pull/44) distinguishes local regression coverage from standard CI coverage.

The local regression comprised 117 executions, with Firefox excluded because of a documented host compatibility issue. Standard CI subsequently validated all 131 configured executions, including Firefox.

This demonstrates transparent communication of validation limitations without overstating local coverage.

For the evidence validation and publication architecture that supports this review, see [ADR-011 — Standardised execution evidence](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-011-standardised-execution-evidence.html).

### 5.5 Validating failure behaviour

Changes affecting assertions, reporting, execution status or CI quality gates **SHOULD** include controlled negative-path validation.

The objective is to establish that the framework correctly identifies and communicates failures, rather than merely demonstrating successful execution.

**Practical example — expected-failure safeguards.**

[Pull request #45 — Introduce expected-failure safeguards](https://github.com/AndrewDobbinsQA/playwright-automation/pull/45) introduced ten independent framework regression scenarios.

The validation included controlled situations where unrelated exceptions, teardown failures and unexpected passes needed to produce unsuccessful execution outcomes.

This demonstrates why changes to the framework's interpretation of test results require additional validation beyond conventional application regression testing.

**Practical example — performance threshold enforcement.**

[Pull request #49 — API performance testing with Grafana k6](https://github.com/AndrewDobbinsQA/playwright-automation/pull/49) documents successful performance execution, an intentionally breached latency threshold and subsequent recovery.

The controlled failure verified that the workflow reported an unsuccessful outcome whilst retaining diagnostic evidence. Restoring the original threshold subsequently demonstrated successful recovery.

These activities provided confidence that the performance quality gate would behave correctly when both acceptable and unacceptable conditions were encountered.

## 6. Constructive feedback and contributor development

### 6.1 Providing effective feedback

Review feedback **SHOULD** be specific, actionable and supported by clear reasoning.

A useful review comment should communicate:

- What has been observed.
- Why it matters.
- What improvement or clarification is required.

Where appropriate, reviewers should reference an established engineering standard, demonstrate an alternative approach or explain the potential consequences of the existing implementation.

### 6.2 Distinguishing review priorities

Not every review observation needs to prevent a change from being merged.

| Classification | Purpose |
| --- | --- |
| **Blocking** | A significant correctness, reliability, security or mandatory standards concern that must be resolved before merging. |
| **Recommendation** | An improvement that would provide value but is not essential to the current change. |
| **Question** | A request for clarification or further understanding. |
| **Positive feedback** | Recognition of effective implementation or engineering practice. |

Reviewers **SHOULD** communicate the importance of their feedback explicitly, avoiding unnecessary delays caused by treating personal preferences as mandatory requirements.

### 6.3 Practical feedback examples

The following examples illustrate how review feedback can be made more constructive.

**Example — synchronisation.**

Discouraged:

> Don't use fixed waits.

Recommended:

> **Blocking:** This fixed wait may introduce intermittent failures when the application responds more slowly than expected. Could we wait for the relevant application state instead? This would improve reliability and align with the synchronisation guidance in ENG-001.

**Example — reusable components.**

Discouraged:

> This should be refactored.

Recommended:

> **Recommendation:** The existing authentication fixture may already provide the customer provisioning behaviour required here. Reusing it could reduce duplication and centralise future maintenance.

**Example — validation evidence.**

Discouraged:

> Have you actually tested this?

Recommended:

> **Question:** The change affects a shared database fixture. Which dependent scenarios have been executed, and has connection cleanup been verified?

**Example — recognising good practice.**

> The independent API and database assertions provide useful additional confidence in the profile update. I particularly like that the test verifies preservation of unrelated customer attributes rather than checking only the updated fields.

### 6.4 Responding to feedback

Authors **SHOULD** approach review feedback as an opportunity to improve the implementation and develop their understanding.

Where a recommendation is not adopted, the reasoning should be explained constructively. An alternative implementation may be equally appropriate where it satisfies the requirements and engineering standards.

Reviewers should remain open to being challenged and recognise that effective engineering decisions can have more than one valid solution.

### 6.5 Resolving disagreements

Disagreements **SHOULD** be resolved through discussion of requirements, evidence, engineering principles and associated trade-offs.

Where appropriate, contributors may compare alternative implementations or perform additional validation to establish the most suitable approach.

Unresolved significant concerns should be escalated to the maintainer or appropriate technical decision-maker. The agreed decision and reasoning should be documented where they may affect future contributions.

### 6.6 Supporting contributor development

Reviewers **SHOULD** adapt their feedback to the contributor's experience and provide sufficient context to support learning.

Effective approaches include:

- Explaining the reasoning behind engineering standards.
- Providing targeted examples or relevant documentation references.
- Offering collaborative investigation or pair programming where beneficial.
- Encouraging contributors to propose their own solutions.
- Recognising improvements and effective engineering decisions.

The objective is to develop contributor confidence and independence, rather than create reliance on a single experienced reviewer.

### 6.7 Turning review findings into improvements

Recurring review findings **SHOULD** be considered opportunities to improve the wider engineering approach.

Potential actions include updating standards, improving onboarding guidance, introducing reusable components or automating repetitive validation checks.

Addressing the underlying cause can reduce future review effort and improve consistency across the team.

## 7. Review outcomes and merge readiness

### 7.1 Review outcomes

The outcome of a review should communicate whether the proposed changes are ready to be integrated.

| Outcome | Meaning |
| --- | --- |
| Approved | The reviewer is satisfied that the changes meet the applicable expectations. |
| Changes requested | Identified concerns must be resolved before merging. |
| Commented | Feedback or questions have been provided without a formal approval decision. |

Within an individually maintained project, completion of a structured self-review should be recorded separately from independent peer approval.

### 7.2 Continuous integration

Authors and reviewers **MUST** confirm that the required CI checks have completed successfully for the revision being considered for merging.

Reviewers should consider what each check validates and whether additional verification is required for the proposed changes.

Failed or incomplete required checks **MUST NOT** be disregarded simply to progress a pull request.

### 7.3 Expected failures

Documented expected failures should be distinguished from conventional passes and unexpected failures.

When reviewing execution results, authors and reviewers **MUST** establish that:

- Accepted expected failures correspond to documented defects.
- The intended failure conditions have been observed.
- No unexpected failures or safeguard violations have been concealed.
- Relevant defect references and supporting evidence remain available.

Unexpected passes should also be investigated, as they may indicate that a documented defect has been resolved or that the assumptions underlying the test have changed.

The framework's expected-failure safeguards support this assessment but do not replace engineering judgement. See [ENG-001, section 7](https://andrewdobbinsqa.github.io/playwright-automation/standards/automation-coding-standards.html#7-assertions-failure-diagnostics-and-expected-failure-safeguards) for the underlying assertion, diagnostic and safeguard standards, and [ADR-009 — Expected failure safeguards](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-009-expected-failure-safeguards.html) for the architectural rationale.

### 7.4 Resolving review findings

Blocking review findings **MUST** be resolved before merging.

Where a change is made in response to feedback, the relevant implementation and validation evidence should be reassessed. Further review may be required where the revised implementation materially changes the previously assessed risk.

Non-blocking recommendations may be deferred where justified, with follow-up work recorded when appropriate.

### 7.5 Merge readiness

A pull request is ready to merge when:

- The intended requirements and applicable pre-merge acceptance criteria have been satisfied.
- Applicable engineering standards have been followed.
- Relevant validation evidence has been reviewed.
- Required CI checks have passed.
- Blocking review findings have been resolved.
- Known limitations and remaining risks have been communicated.
- Applicable independent review requirements have been satisfied.

Merge readiness applies to the proposed repository changes. It does not independently establish that the application is ready for a production release. [ADR-015 — Evidence-backed release readiness](https://andrewdobbinsqa.github.io/playwright-automation/architecture/adr-015-evidence-backed-release-readiness.html) defines a separate assessment of coordinated regression evidence to inform release decisions, not to grant release approval.

### 7.6 Post-merge verification

Where merging introduces changes to published documentation, execution infrastructure or delivery processes, appropriate post-merge verification **SHOULD** be performed.

Follow-up validation activities should be identified explicitly so that incomplete work is not represented as completed.

## 8. Author and reviewer checklists

### 8.1 Author checklist

Before requesting review:

- The change has a clearly defined purpose and scope.
- The associated issue and acceptance criteria are referenced.
- Applicable engineering standards have been followed.
- The proposed changes have been self-reviewed.
- Appropriate local validation has been completed.
- Execution evidence and limitations are documented.
- Unrelated changes and temporary files have been removed.
- Relevant documentation and coverage information have been updated.

### 8.2 Reviewer checklist

Before approving a pull request:

- The requirements and intended behaviour are understood.
- The implementation has been assessed against the applicable standards.
- Test coverage and validation are proportionate to the identified risks.
- Potential effects on dependent components have been considered.
- Execution evidence and known limitations have been reviewed.
- Required CI checks have been verified.
- Expected failures and unexpected outcomes have been appropriately assessed.
- Blocking concerns have been resolved.
- Feedback is constructive and supports contributor development.

### 8.3 Final verification checklist

Before merging:

- Applicable pre-merge acceptance criteria are satisfied.
- Required reviews and status checks are complete.
- Significant unresolved concerns are not outstanding.
- Remaining limitations and follow-up work are recorded.

After merging:

- Relevant post-merge validation is completed.
- The associated issue and project status are updated.
- The completed development branch is removed.
