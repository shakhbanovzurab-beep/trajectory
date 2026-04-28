---
title: "LLM Course Reviewer Rubric"
aliases: [agent-reviewer-rubric, course-quality-rubric, 5-criterion-rubric]
tags: [lms, education, quality-control, llm, ai, rubric]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# LLM Course Reviewer Rubric

The Trajectory LMS uses a dedicated Agent-reviewer to evaluate course modules before publication. The reviewer applies a 5-criterion rubric scored on a 0–10 scale per criterion, with a composite pass threshold of 8/10. The rubric targets the "Строим LLM с нуля" course but is designed to generalize to any technical programming course in the LMS.

## Key Points

- **5 criteria scored 0–10:** Each criterion is evaluated independently; the composite score is the average or weighted sum
- **Pass threshold: 8/10** — modules scoring below 8 are returned with actionable feedback for revision before publication
- **Glossary requirement:** Key technical terms (e.g., "attention mechanism", "gradient", "tokenizer") must be defined at first use within each module
- **Agent-based evaluation:** The reviewer is implemented as a Claude Agent call with `allowed_tools=[]` and `max_turns=2`, producing a structured score report
- **Impartial by design:** The Agent-reviewer receives no context from the course author during evaluation — it assesses the module as a student would encounter it

## Details

The 5 criteria cover distinct dimensions of course module quality. **Technical accuracy** (criterion 1) checks whether code examples run correctly, mathematical formulations are sound, and claims about model behavior match the literature. **Pedagogical clarity** (criterion 2) assesses whether explanations build from prior concepts, use concrete examples, and avoid unexplained jargon. **Exercise quality** (criterion 3) evaluates whether Python/notebook exercises test understanding rather than copying code, have clear problem statements, and have verifiable expected outputs. **Completeness** (criterion 4) checks that the module covers all topics promised in its title and summary, with no significant gaps. **Engagement** (criterion 5) measures whether the module uses varied step types (reading + code + quiz), includes motivating context for why concepts matter, and avoids walls of uninterrupted text.

The glossary requirement is enforced as a pre-condition rather than a scored criterion: if a module uses more than 3 undefined technical terms on first appearance, the reviewer flags it as a blocking issue before scoring. This prevents artificially high scores for technically correct but inaccessible content. The glossary entries themselves are typically delivered as definition blocks within the reading (block) step type.

The Agent-reviewer implementation uses the same pattern as the LMS's autograding system — a programmatic Claude API call that receives the serialized module content (all steps in sequence) and returns a structured JSON response with per-criterion scores, short justifications for each score, and a list of revision suggestions for any criterion below 8. The structured output format is enforced via a system prompt that defines the expected JSON schema, preventing free-form responses that would require additional parsing.

The 8/10 threshold design philosophy: a score of 8 means the module is good — a student working through it will learn what it promises, can complete all exercises, and won't encounter significant errors. It does not mean the module is perfect. Scores of 9–10 represent genuinely exceptional modules that could serve as reference implementations. Scores below 8 indicate systemic problems (major gaps, broken exercises, or confusing explanations) that require substantive revision, not cosmetic edits.

## Related Concepts

- [[concepts/llm-course-curriculum-design]] - The course structure that uses this rubric for module quality control
- [[concepts/lms-step-component-architecture]] - The step types evaluated by criterion 3 (exercise quality) and criterion 5 (engagement)
- [[concepts/lms-notebook-platform-features]] - Notebook per-cell autograde complements the Agent-reviewer for automated exercise verification
- [[concepts/lms-quiz-modes]] - Quiz steps are one of the engagement dimensions in criterion 5

## Sources

- [[daily/2026-04-23.md]] - Session (11:24): Agent-reviewer with 5-criterion rubric on 0-10 scale and 8/10 pass threshold planned as quality gate for LLM course modules; glossary requirement specified
