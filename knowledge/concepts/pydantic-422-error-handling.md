---
title: "Pydantic 422 Error Handling"
aliases: [pydantic-validation-errors, 422-detail-format]
tags: [backend, frontend, error-handling, pydantic, fastapi]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Pydantic 422 Error Handling

FastAPI returns HTTP 422 responses when Pydantic validation fails, with a `detail` field that is an array of error objects — not a plain string. Frontend code that assumes `detail` is a string will fail to display the actual error message, showing `[object Object]` or nothing instead.

## Key Points

- Pydantic 422 `detail` format: `[{"type": "...", "loc": ["body", "field"], "msg": "human-readable message"}, ...]`
- Frontend error handlers must parse `detail[0].msg` or join all `.msg` values, not treat `detail` as a string
- In Trajectory, the toast notification showed no useful error text because the handler expected `err.detail` to be a string
- This surfaced when sending 143 URLs to the shop parser with a Pydantic `max_length=20` limit on the URL list
- The fix has two parts: (1) raise the validation limit to match actual usage, (2) fix the frontend to parse the array format

## Details

FastAPI uses Pydantic for request validation. When a request body fails validation — for example, a list exceeds its `max_length` constraint — FastAPI automatically returns a 422 Unprocessable Entity response. The response body follows a standard format: `{"detail": [{"type": "value_error", "loc": ["body", "urls"], "msg": "List should have at most 20 items after validation, not 143", "input": [...]}]}`. The `detail` field is always an array of validation error objects, even when there is only one error.

A common frontend mistake is to treat the `detail` field as a string (e.g., `toast.error(err.detail)` or `toast.error(err.response.data.detail)`). When `detail` is an array, JavaScript's implicit string conversion produces `[object Object]` or the toast library may display nothing at all. The correct approach is to extract the human-readable message: `const msg = Array.isArray(detail) ? detail.map(e => e.msg).join('; ') : detail`. This handles both Pydantic's array format and FastAPI's custom string `detail` format (used in manually raised `HTTPException`).

In the Trajectory shop parser case, the user attempted to parse 143 URLs but the `ParseRequest` model had `max_length=20` on the URL list field. The Pydantic validation correctly rejected the request, but the frontend's toast notification was silent because it couldn't render the array-format error. The root fix was twofold: the URL limit was raised to 500 to accommodate real usage, and the error handling logic was corrected to parse the Pydantic error format.

## Related Concepts

- [[concepts/shop-parser-architecture]] - The parser service where this validation error was encountered
- [[concepts/bulk-operation-scalability]] - The large batch size that triggered the validation limit
- [[concepts/pydantic-type-coercion]] - A distinct 422 cause: Pydantic v2 does not coerce `""` to `float`; requires `field_validator(mode="before")` on the backend and `isNaN` guard on the frontend

## Sources

- [[daily/2026-04-14.md]] - Session (10:41): 422 errors from Pydantic when parsing 143 URLs; toast showed no text because detail is an array of objects, not a string
- [[daily/2026-05-01.md]] - Session (04:22): 422 on GPA field — different cause (empty string not coerced to float); see [[concepts/pydantic-type-coercion]]
