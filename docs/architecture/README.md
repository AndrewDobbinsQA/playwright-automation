# Architecture decision records

A record of significant architectural decisions, their rationale, considered alternatives and consequences.

Explore the [published decision library](https://andrewdobbinsqa.github.io/playwright-automation/architecture/) for an automatically generated index of individual records.

## Recording architecture decisions

Record a decision when it materially influences the framework's architecture, testing capabilities, infrastructure, interfaces, security, maintainability or execution evidence. Routine implementation choices and minor refinements do not generally need separate records.

Use the [ADR template](https://github.com/AndrewDobbinsQA/playwright-automation/blob/main/docs/architecture/adr-template.md). Keep each record focused on one significant decision, normally around 200–350 words, with links to relevant implementation, existing guidance and evidence rather than repeated technical detail.

### Numbering and traceability

- Allocate the next unused sequential reference, starting at ADR-001. Use the reference as the filename prefix (for example, `adr-011-short-title.md`); do not reuse or renumber existing references.
- Record the date the ADR is written, its author and whether it is retrospective or prospective. A retrospective record documents an existing decision; its recording date does not imply the original decision was made on that date.
- Where historical evidence is incomplete, distinguish alternatives for comparison from options actually evaluated. Do not infer undocumented historical motivations, dates or validation results.
- Link to relevant issues, pull requests, implementation revisions, evidence and supporting documentation. Prefer identifiable revisions when citing historical implementation evidence.
- List links to other ADRs under a separate **Related architecture decisions** section, using their reference and concise title in numerical order without duplicates. Related decisions may precede or follow the recorded decision; a link to a subsequent decision does not imply that its capabilities existed when the original decision was recorded. Preserve the original decision and supporting evidence.

### Decision lifecycle

| Status | Meaning |
| --- | --- |
| Proposed | A decision under consideration. |
| Accepted | An agreed architectural decision. |
| Superseded | Replaced by a subsequent decision. |
| Deprecated | No longer applicable or recommended, without an identified replacement. |
| Rejected | Considered but not adopted. |

Record significant decisions before implementation where practical. A proposal can be accepted or rejected after review. If an accepted decision is replaced, retain its original rationale, change its status to Superseded and add a `Superseded by` metadata row containing the replacement ADR reference. Record the replacement separately. Where a decision is deprecated or rejected, retain the reasoning and relevant evidence.

Git history provides change traceability; individual ADR version numbers are not required. Correct factual errors and maintain links without silently rewriting the historical rationale. Use the existing issue and pull request workflow for decision review and approval.

### Documentation impact

During issue planning and pull request preparation, consider whether a change introduces or supersedes a significant architecture decision and whether the README, technical report, engineering standards, contributor onboarding guidance or capability dashboards need updating.

The [engineering documentation hub](https://andrewdobbinsqa.github.io/playwright-automation/documentation.html) provides complementary guidance on coding standards, peer review, onboarding and responsible AI assistance. Not every change requires every resource to be updated. Keep references current and update substantive engineering guidance through the established document versioning approach.

### Publishing and validation

Save the completed record in this directory. The Markdown metadata and content are authoritative. From the repository root, generate and validate the decision pages and library together with the engineering standards:

```bash
python3 scripts/build_documentation.py
python3 scripts/build_documentation.py --check
```

Review the generated navigation and links before submitting the change. The decision index is generated automatically from record metadata; do not maintain a second manual catalogue or edit generated HTML directly.
