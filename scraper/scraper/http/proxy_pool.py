"""HTTP/SOCKS5 proxy pool with simple health scoring."""

from __future__ import annotations

import secrets
from dataclasses import dataclass, field


@dataclass
class Proxy:
    """One proxy URL + a running health score (0..100, higher is better)."""

    url: str
    score: int = field(default=80)


class ProxyPool:
    """Round-pick of healthy proxies. Empty pool ⇒ direct connection."""

    def __init__(self, urls: list[str]) -> None:
        self._proxies = [Proxy(url=u) for u in urls if u]
        self._ejected: set[str] = set()

    def acquire(self) -> Proxy | None:
        """Return one healthy proxy chosen at random, or ``None`` when pool is empty."""
        healthy = [p for p in self._proxies if p.url not in self._ejected and p.score > 0]
        if not healthy:
            return None
        return secrets.choice(healthy)

    def report(self, proxy: Proxy | None, ok: bool) -> None:
        """Adjust ``proxy.score`` based on success/failure; eject when score hits 0."""
        if proxy is None:
            return
        proxy.score = min(100, proxy.score + 5) if ok else max(0, proxy.score - 20)
        if proxy.score <= 0:
            self._ejected.add(proxy.url)

    def healthy_count(self) -> int:
        """Number of proxies still allowed to serve traffic."""
        return sum(1 for p in self._proxies if p.url not in self._ejected and p.score > 0)
