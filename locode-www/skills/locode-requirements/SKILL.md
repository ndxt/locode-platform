---
name: locode-requirements
description: Analyze supplied documents and user input into traceable, testable requirements for a Locode application; use for requirement drafting, clarification, domain research, or requirement changes before implementation.
---

# Locode Requirements

Turn the available business evidence into a requirements document that a developer can review
and use for Locode design. Work on the requested application and scope. A requirement draft does
not authorize building, publishing, changing permissions, or executing business operations.

## Evidence and decisions

- Resolve the supplied Word, PDF, text, existing requirement files and user input to their actual
  identities. Read their contents with available format-aware tools; retain page/section/table
  locations and observed revisions or hashes. Unreadable material remains an explicit source gap.
- Read `references/source-evidence.md` when extracting mixed-format materials, researching domain
  standards or comparing products. Use the available readers/search tools; their presence is not
  guaranteed by this Skill. Do not infer current standards from memory or invent unavailable tools.
- Distinguish observed facts, proposed improvements, assumptions, open questions and developer
  decisions. A competitor feature or researched practice is a suggestion until adopted; a standard
  applies only with evidence of its version and relevant scope. Preserve contrary sources.
- Clarify decisions that change business behavior or scope; continue independent requirements
  while their dependent clauses remain pending. Reuse decisions the developer already made.

## Requirements document

Read `references/requirement-document.md` for initial drafting or substantive changes. Preserve an
existing useful format. Describe each in-scope requirement with its source, actor, behavior and
observable acceptance condition. Cover relevant data, state transitions, permissions, exceptions
and nonfunctional constraints; do not invent approval flows or rebuild platform master data.

Review coverage against the supplied materials and stated scope, including unreadable and
contradictory sections. Keep optional proposals outside the confirmed implementation scope.
Report what can proceed and the specific decisions still needed. A polished document is not
developer confirmation or implementation evidence.

## Handoff and persistence

- Save to the requested requirement document, preserving its identity and existing reviewed IDs.
  Follow the saving route in `references/requirement-document.md`; report unsupported persistence
  accurately. For long tasks, also use `skill://locode/references/durable-task-workflow.md`.
- When development is requested, hand off the confirmed source clauses/version, pending
  decisions and acceptance clauses to `locode` and its
  `skill://locode/references/business-delivery-workflow.md`. Ontology is optional and uses
  `locode-ontology` only when selected. Do not create an implementation plan or model merely to
  finish a text edit.
- Development coverage uses the existing plan and
  `skill://locode/references/cross-domain-acceptance.md`. Refer to the relevant source clauses,
  actual artifacts and evidence in ordinary notes; numbering is optional. Do not require a machine
  requirement inventory or allocation before development, or infer implementation from a checklist.
