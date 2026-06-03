---
title: "python-doctor CC<15 via Helper Extraction"
aliases: [cyclomatic-complexity-helper, cc-15-rule, build-inputs-refactor, ternary-chain-extraction]
tags: [backend, python, python-doctor, refactoring, patterns, code-quality]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# python-doctor CC<15 via Helper Extraction

python-doctor enforces a cyclomatic complexity ceiling of **CC<15 per function**. The most common way a service function crosses this ceiling is by accreting `if profile else` ternaries or branch chains inline as new fields are threaded through it — each branch adds one to CC, and a function that orchestrates 10–15 field decisions tips over without anything obviously "complex" being added. The fix is to extract the per-field decisions into a typed helper, leaving the orchestrator flat. **Never suppress complexity for the convenience of inlining.** On 2026-06-03 the roadmap orchestrator's `build_inputs` function hit CC=19 from ternary chains; extracting a helper dropped it under 15 with no behavioral change.

## Key Points

- CC<15 is a hard rule in CLAUDE.md — complexity suppressions are explicitly forbidden, the fix must be a real refactor
- Common trigger: a "build inputs from profile" or "assemble payload" function that grows by one branch per field
- Fix pattern: extract the per-field decision into a helper (`_field_from_profile(profile, field, default)` or similar), reducing the orchestrator to a flat dictionary build
- Helper extraction works because CC is per-function: pushing branches into a helper resets the count, and the helper itself stays simple because it only handles one decision shape
- Adjacent symptom: the function also tends to violate the 75-line zen rule once it carries 10+ inline ternaries — the same extraction fixes both

## Details

Cyclomatic complexity counts the number of independent paths through a function. Each `if`, `elif`, `and`, `or`, ternary `x if cond else y`, `try/except`, and loop adds to the count. A function with a single linear flow has CC=1; one with a moderate amount of branching sits at CC=5–10; CC≥15 in python-doctor's view is "too many decisions to hold in one head." The rule isn't arbitrary — it tracks the well-established empirical correlation between CC and bug density, and it prevents the slow growth of "just one more branch" that turns a clean function into one no reviewer fully reads.

The roadmap orchestrator hit CC=19 specifically because `build_inputs` was building a flat dict of inputs from a partially-populated profile, and each field had the shape `inputs[k] = profile.foo if profile and profile.foo else default`. Each such line contributes ~2 to CC (the ternary plus the `and`). Ten such lines puts you near 20. Inlining feels natural — the function is "just data shuffling" — but it accumulates complexity steadily. The refactor extracts a helper that takes the profile, an attribute name, and a default, returning the resolved value. The orchestrator becomes:

```python
def build_inputs(profile):
    return {
        "k1": _profile_or_default(profile, "foo", DEFAULT_FOO),
        "k2": _profile_or_default(profile, "bar", DEFAULT_BAR),
        ...
    }
```

The orchestrator now has CC near 1 (no branching, just a dict literal calling a function per entry). The helper has CC=3 or so (a guard plus the resolution). Total complexity in the module didn't drop in some abstract sense — it was redistributed across two functions of which neither exceeds the limit. That's the point: CC is a per-function readability metric, and the refactor keeps each function within the budget a reviewer can hold at once.

The same pattern applies to "build payload for external API," "assemble template context," "construct query filters" — anywhere a function's job is to make N independent decisions and collect the results. The general rule of thumb: if a function is approaching CC=10–12 with mostly homogeneous branches, extract before adding the next one. Waiting until python-doctor flags it means a larger refactor at a less convenient moment.

## Related Concepts

- [[concepts/trajectory-roadmap-feature]] — The feature where this refactor was applied to `build_inputs` in the orchestrator service
- [[concepts/react-doctor-lint-patterns]] — The frontend analog: lint-driven refactors that push code toward smaller, more testable units; same philosophy across both stacks
- [[concepts/usereducer-migration-pitfalls]] — Different rule (5+ useState), same shape: a quality tool flags a function/component that grew by accretion, and the fix is a focused refactor rather than a suppression

## Sources

- [[daily/2026-06-03.md]] — Session (09:06): `build_inputs` in the roadmap orchestrator service flagged with CC=19 due to repeated `if profile else` ternaries threading field decisions inline; extracted into a per-field helper to drop CC under 15, matching CLAUDE.md's no-suppression rule
