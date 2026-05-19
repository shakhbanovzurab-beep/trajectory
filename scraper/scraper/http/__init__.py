"""Anti-bot HTTP layer: rotation, throttling, proxy pool, FlareSolverr fallback."""

from scraper.http.client import AntiBotClient, FetchResponse

__all__ = ["AntiBotClient", "FetchResponse"]
