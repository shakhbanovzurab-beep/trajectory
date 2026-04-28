---
title: "LMS Quiz Component Modes"
aliases: [quiz-modes, quiz-types, single-multi-input-match]
tags: [lms, frontend, components, education, quiz]
sources:
  - "daily/2026-04-22.md"
created: 2026-04-22
updated: 2026-04-22
---

# LMS Quiz Component Modes

The Trajectory LMS quiz step (`QuizStep.tsx`) supports 4 distinct interaction modes: single-choice, multi-choice, text-input, and matching (connect correct pairs). All modes support per-option explanations — after submission, each option shows why it is correct or incorrect, providing immediate educational feedback beyond a simple right/wrong indicator.

## Key Points

- **Single-choice:** Radio button selection, one correct answer — the classic quiz format
- **Multi-choice:** Checkbox selection, multiple correct answers — requires selecting all correct options
- **Text-input:** Free-text entry, validated against expected answer(s) — for definitions, terms, or computed values
- **Matching:** Connect pairs from two columns — tests understanding of relationships (e.g., concept-to-definition, term-to-example)
- All 4 modes include per-option explanations shown after submission, explaining why each option is correct or incorrect
- Quiz subcomponents are organized in `frontend/src/components/learn/quiz/`

## Details

The quiz architecture uses a single `QuizStep.tsx` component that delegates rendering to mode-specific subcomponents based on the step's `quiz_type` field. This follows a strategy pattern similar to the overall step type dispatch in the LMS — a single entry point selects the appropriate renderer based on a type discriminator. The subcomponents share common UI patterns (submit button, result indicator, explanation display) but differ in their input mechanism and validation logic.

The per-option explanation feature is a key educational design decision. Rather than simply marking answers as correct or incorrect, each option carries an explanation string that is revealed after submission. For single-choice and multi-choice modes, this means every option (not just the selected one) can display an explanation — the student sees both why their choice was right/wrong and why each alternative was right/wrong. For the matching mode, explanations appear per pair after submission. For text-input, the explanation describes the expected answer and common mistakes. This approach mirrors the pedagogy used in professional learning platforms like Yandex Praktikum, where understanding *why* an answer is wrong is as valuable as knowing the correct answer.

The matching mode ("connect correct pairs") is the most complex interaction pattern. It requires rendering two columns of items and allowing the user to draw connections between them. The UI and interaction model for this mode — drag-and-drop vs. click-to-select vs. dropdown — was specified as part of the 2026-04-22 rewrite but was not fully verified before the session ended due to a rate limit.

## Related Concepts

- [[concepts/lms-step-component-architecture]] - The overall step type system that quiz is part of
- [[concepts/browser-python-runner]] - Another interactive step type that requires user input and produces feedback

## Sources

- [[daily/2026-04-22.md]] - Session (21:35): Quiz types clarified as single-choice, multi-choice, text-input, and matching; all with per-option explanations; quiz subcomponents in frontend/src/components/learn/quiz/
