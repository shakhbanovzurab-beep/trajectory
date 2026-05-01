---
title: "Pydantic v2 Type Coercion — Empty String to Numeric"
aliases: [pydantic-coercion, empty-string-float, gpa-422, pydantic-field-validator]
tags: [backend, frontend, pydantic, validation, fastapi, debugging]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# Pydantic v2 Type Coercion — Empty String to Numeric

Pydantic v2 does not automatically coerce an empty string `""` into a numeric type (`float`, `int`). When a browser submits a form with an optional numeric field left blank, the raw value sent may be `""` rather than `null` or `undefined` — for example, from a stale JS bundle, browser form serialization, or an unguarded `value || ""` pattern in React. This produces a 422 validation error that can be hard to diagnose because the field appears optional.

## Key Points

- Pydantic v2 strict-ish mode: `""` is not coerced to `float` — it raises `InputValueError: Input should be a valid number`
- The 422 occurs even if the field is `Optional[float]` — Pydantic tries to parse `""` as a float before applying the Optional fallback
- Frontend defense: before sending, convert `""` to `null` — e.g., `value.trim() === "" || isNaN(Number(value)) ? null : Number(value)`
- Backend defense: add a `@field_validator("gpa", mode="before")` that coerces `""` or whitespace-only strings to `None`
- Defense at both layers is preferred: the frontend fix prevents the 422, the backend fix makes the API robust against any client (curl, Postman, other frontends)

## Details

The Trajectory onboarding step 2 collects a GPA field (`Optional[float]`). When a student leaves the field blank, browsers or cached JS bundles may serialize the empty input as `""` instead of omitting the field. Pydantic v2's coercion mode attempts to cast `""` to `float`, fails, and returns a 422 with `detail[0].msg = "Input should be a valid number, unable to parse string as a number"`.

The bug surfaced as a 422 on step 2 submission for students who left GPA blank. The root cause was two-sided: old cached JS was sending `""` when the field was empty (rather than the `null` the updated frontend now sends), and the backend had no guard against this edge case.

**Frontend fix** — normalize empty/NaN before submitting:
```ts
const gpa = raw.trim() === "" || isNaN(Number(raw)) ? null : Number(raw);
```

**Backend fix** — `field_validator` applied before Pydantic's type parsing:
```python
@field_validator("gpa", mode="before")
@classmethod
def coerce_empty_gpa(cls, v):
    if isinstance(v, str) and v.strip() == "":
        return None
    return v
```

The `mode="before"` is essential — it runs the validator on the raw input before Pydantic attempts type coercion, so `""` is converted to `None` before Pydantic tries to parse it as a float.

This pattern generalizes to any optional numeric field in a FastAPI schema that may receive empty strings from form-based or stale-JS clients: age, salary, score, rating, etc.

## Concurrent Schema Bug: GPA Scale 0–5 vs 0–100

A separate schema issue was discovered alongside the empty-string coercion bug during the same testing session: the GPA field had a `max_value=5.0` constraint in the Pydantic schema and a capped input range in `Step2Education.tsx`, while the intended scale is 0–100 (reflecting Russian GPA conventions where 100 is the maximum). Students entering 85 received a 422 because 85 > 5. Both the Pydantic model and the frontend component were updated to use `max_value=100.0` and `max={100}`.

This is a validation constraint bug, not a coercion bug — the value 85 is a valid float but exceeds the schema's range. The fix is straightforward (change the max constant in two places), unlike the empty-string coercion which requires both client normalization and a `field_validator`.

## Distinction from 422 Detail Format Issue

This bug is different from the existing `pydantic-422-error-handling` concept (which covers how the `detail` field is an array, not a string). Both produce 422 responses, but at different stages: the array/string issue is about parsing the error response on the frontend; this issue is about preventing the 422 from occurring by correctly sanitizing input on both sides.

## Related Concepts

- [[concepts/pydantic-422-error-handling]] — How to parse the 422 `detail` array on the frontend when validation errors do occur
- [[concepts/trajectory-onboarding-flow]] — The onboarding step where this bug was discovered
- [[concepts/trajectory-security-audit]] — Input validation principle: sanitize at system boundaries (both client and server)

## Sources

- [[daily/2026-05-01.md]] — Session (04:22): 422 on step2 when GPA field empty — browser/old JS cache sent `""` instead of `null`; Pydantic v2 does not coerce `""` to float; fixed with `trim() + isNaN` on frontend and `field_validator` with `mode="before"` on backend
