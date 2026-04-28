---
title: "GitHub OAuth Provider"
aliases: [github-oauth, github-integration, github-provider]
tags: [oauth, github, backend, integrations, authentication]
sources:
  - "daily/2026-04-24.md"
created: 2026-04-24
updated: 2026-04-24
---

# GitHub OAuth Provider

A GitHub OAuth 2.0 provider (`GitHubOAuthProvider`) was added to the Trajectory integrations framework on 2026-04-24, following the existing provider pattern (Google, Microsoft, Yandex). The provider enables students to link their GitHub accounts for LMS git-task steps, where the platform creates repositories in the student's own GitHub profile.

## Key Points

- Implements the `OAuthProvider` base class with `authorize_url`, `exchange_code`, `refresh`, `revoke`, and `userinfo` methods
- GitHub does not support PKCE — the `code_challenge` parameter is accepted in the interface but not sent to GitHub
- GitHub tokens are treated as long-lived (no default expiration); marked expired only on 401 from the API
- Default scopes: `repo` (full repo access for creating/reading/deleting) and `read:user` (profile info)
- Token revocation uses GitHub's non-standard `DELETE /applications/{client_id}/grant` with basic auth

## Details

The `GitHubOAuthProvider` in `backend/app/services/oauth/github_provider.py` follows the strategy pattern established by the existing OAuth providers. Each provider implements the same interface but handles provider-specific quirks. GitHub has several notable differences from the Google/Microsoft/Yandex providers:

**No PKCE support.** Most modern OAuth providers support Proof Key for Code Exchange (PKCE) as an additional security layer. GitHub's OAuth implementation does not. The provider accepts the `code_challenge` parameter in its `authorize_url` method signature (required by the base class interface) but ignores it via `# noqa: ARG002`. The PKCE verifier is still generated and stored in the state store for local verification, but it's not sent to GitHub.

**Token expiration quirks.** GitHub user-to-server tokens do not expire by default — expiration is an opt-in setting on the GitHub App configuration. The provider handles this by treating `expires_in=0` (or absent) as "no expiration" and setting `expires_at=None`. The `refresh` method is implemented for completeness (in case the app enables expiration) but may never be called in practice.

**Scope format inconsistency.** GitHub uses space-separated scopes in the authorization URL but returns comma-separated scopes in the token response. The `_parse_token_response` function handles this by splitting on both commas and spaces: `raw_scope.replace(",", " ").split()`.

**Non-standard revocation.** While most OAuth providers accept a POST to a revocation endpoint, GitHub requires a DELETE request to `/applications/{client_id}/grant` with HTTP basic authentication (client_id:client_secret) and the access token in the JSON body.

Configuration is managed via three new settings in `config.py`: `github_oauth_client_id`, `github_oauth_client_secret`, and `github_oauth_redirect_uri` (defaulting to `https://trajectory.tech/api/integrations/oauth/github/callback`). The provider is registered in `oauth_service.py`'s `_PROVIDERS` dict and enabled in `integrations_oauth.py`'s `_ALLOWED_PROVIDERS` frozenset.

The `_NullCloser` utility class wraps an injected `httpx.AsyncClient` so that `async with` blocks don't close a shared client — useful for testing and dependency injection.

## Token Storage and Encryption

OAuth tokens obtained through the GitHub provider are encrypted at rest using Fernet symmetric encryption before storage in the `oauth_accounts` table. The encryption key (`KMS_KEK_B64`) must be configured as an environment variable and propagated to the Docker container. Deployment on 2026-04-24 revealed that missing this key causes a silent Internal Server Error on the OAuth callback — see [[concepts/oauth-token-encryption]] for the encryption architecture and [[concepts/deployment-env-propagation]] for the three-failure debugging chain.

## Related Concepts

- [[concepts/lms-git-task-github-migration]] - The git-task migration that motivated adding GitHub OAuth
- [[concepts/oauth-token-encryption]] - Fernet encryption of stored OAuth tokens with KMS_KEK_B64
- [[concepts/deployment-env-propagation]] - Three-failure deployment chain from missing migration, key, and env propagation
- [[concepts/integrations-foundation]] - The 5-phase integrations system that generalized this provider pattern
- [[concepts/trajectory-security-audit]] - OAuth token handling follows security patterns from the audit; secrets stored in env vars, not hardcoded
- [[concepts/websocket-auth-patterns]] - Another authentication integration; both address token management and provider-specific quirks

## Sources

- [[daily/2026-04-24.md]] - Session (~15:00): GitHubOAuthProvider added following existing provider pattern; no PKCE, long-lived tokens, non-standard revocation, scope format inconsistency
- [[daily/2026-04-24.md]] - Session (22:20): Token encryption via Fernet confirmed; deployment debugging of three sequential OAuth callback failures
