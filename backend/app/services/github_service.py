import re

import httpx


_API = "https://api.github.com"
_REPO_RE = re.compile(r"^[A-Za-z0-9_.\-]+/[A-Za-z0-9_.\-]+$")


def parse_github_command(text: str) -> str | None:
    """Return 'owner/repo' if text is a @github command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@github "):
        slug = stripped[8:].strip()
        return slug if slug else None
    return None


def _fmt_number(n: int) -> str:
    if n >= 1000:
        return f"{n / 1000:.1f}k"
    return str(n)


def _contributors_line(contribs: list[dict]) -> str:
    names = [c.get("login", "") for c in contribs[:5]]
    return ", ".join(f"[@{n}](https://github.com/{n})" for n in names if n)


async def _fetch_json(client: httpx.AsyncClient, url: str) -> dict | list | None:
    try:
        resp = await client.get(url)
        if resp.status_code == 200:
            return resp.json()
        return None
    except httpx.HTTPError:
        return None


async def fetch_repo(slug: str) -> str:
    """Fetch GitHub repo info and return a markdown card."""
    if not _REPO_RE.match(slug):
        return "Некорректный формат: ожидается **owner/repo** (например, `huggingface/transformers`)."

    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    async with httpx.AsyncClient(timeout=15, headers=headers) as client:
        repo = await _fetch_json(client, f"{_API}/repos/{slug}")
        if not repo or "id" not in repo:
            return f"Репозиторий **{slug}** не найден или недоступен."

        contribs = await _fetch_json(client, f"{_API}/repos/{slug}/contributors?per_page=5") or []

    name = repo.get("full_name", slug)
    desc = repo.get("description") or "—"
    stars = _fmt_number(repo.get("stargazers_count", 0))
    forks = _fmt_number(repo.get("forks_count", 0))
    issues = repo.get("open_issues_count", 0)
    lang = repo.get("language") or "—"
    url = repo.get("html_url", f"https://github.com/{slug}")
    topics = repo.get("topics", [])

    lines = [
        f"**[{name}]({url})**",
        f"{desc}",
        "",
        f"⭐ {stars}   🍴 {forks}   🐛 {issues} issues   🔤 {lang}",
    ]
    if topics:
        lines.append("`" + "`  `".join(topics[:6]) + "`")
    if isinstance(contribs, list) and contribs:
        lines += ["", f"👥 {_contributors_line(contribs)}"]

    return "\n".join(lines)
