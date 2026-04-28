---
title: "LLM Course Curriculum Design"
aliases: [llm-from-scratch-course, строим-llm-с-нуля, pytorch-llm-curriculum]
tags: [lms, education, llm, pytorch, curriculum, ai]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# LLM Course Curriculum Design

The Trajectory LMS hosts a course "Строим LLM с нуля" (Building LLM from Scratch), structured around a foundational book on LLM construction. The curriculum follows a PyTorch-first philosophy: students build essential PyTorch intuition before approaching LLM-specific content. A dedicated Agent-reviewer evaluates each course module against a 5-criterion rubric with an 8/10 pass threshold.

## Key Points

- **PyTorch-first structure:** Fundamentals (tensors, autograd, training loops) are taught before LLM architecture — students must understand the tool before the application
- **Book-driven content:** Course modules are derived directly from the source book, ensuring technical accuracy and pedagogical coherence
- **Agent-reviewer:** A dedicated review agent scores each module against 5 criteria on a 0–10 scale; modules must score ≥ 8/10 to proceed to production
- **Step type coverage:** Each module uses the full range of LMS step types (block, quiz, python, sql, notebook) to vary the learning modality
- **Quality gate:** The 8/10 threshold balances rigor with throughput — it catches genuinely inadequate content while not blocking technically correct modules over minor style issues

## Details

The "Строим LLM с нуля" course targets learners who want to understand how large language models work by building one from scratch. The PyTorch-first curriculum structure reflects a core pedagogical insight: learners who encounter LLM concepts (attention, embeddings, tokenization) without first understanding PyTorch's gradient system, tensor operations, and training loop structure struggle to reason about why design decisions were made. By front-loading PyTorch fundamentals — covering tensor shapes, broadcasting, `autograd`, custom datasets, and a simple MLP training loop — the course gives students a mental model that makes subsequent LLM concepts land cleanly.

The Agent-reviewer is a quality control mechanism that applies an impartial rubric to course modules before they are published. The reviewer evaluates each module across 5 criteria (see [[concepts/llm-course-reviewer-rubric]]) and produces a numeric score per criterion plus an overall score. The 8/10 pass threshold was chosen deliberately: a threshold of 10/10 would be perfectionist and block good-enough content; a threshold of 6/10 would allow mediocre modules through. At 8/10, a module can have one below-par criterion and still pass if the rest are strong. The reviewer's role is to surface structural problems — missing exercises, incorrect technical claims, unclear explanations — not to optimize for stylistic preferences.

The LMS step types (see [[concepts/lms-step-component-architecture]]) map naturally to different parts of an LLM curriculum. Reading steps (block) deliver conceptual explanations. Python steps let students implement components (e.g., a self-attention layer in pure PyTorch). Notebook steps provide exploratory environments for experiments with hyperparameters or attention visualizations. Quiz steps verify comprehension of key concepts. SQL steps are used sparingly, primarily for dataset exploration exercises.

## Related Concepts

- [[concepts/llm-course-reviewer-rubric]] - The 5-criterion rubric and 8/10 pass threshold used to evaluate course modules
- [[concepts/lms-step-component-architecture]] - The step types (block/quiz/python/sql/notebook) used to compose course modules
- [[concepts/browser-python-runner]] - Pyodide-based Python execution enabling interactive code exercises within the course
- [[concepts/lms-notebook-platform-features]] - Notebook improvements (autosave, autograde, mentor comments) relevant to LLM implementation exercises

## Sources

- [[daily/2026-04-23.md]] - Session (11:24): User requested building an ideal LLM-from-scratch course; PyTorch-first structure decided; Agent-reviewer with 5-criterion rubric and 8/10 pass threshold planned
