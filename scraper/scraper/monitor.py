"""Live terminal dashboard: refreshes once per second from DB + Redis."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field
from datetime import datetime

from rich.console import Console, Group
from rich.live import Live
from rich.panel import Panel
from rich.table import Table
from rich.text import Text
from sqlalchemy import text

from scraper.db.engine import session_factory
from scraper.enums import TaskKind
from scraper.queue import QueueManager
from scraper.queue.redis_conn import build_client


@dataclass
class Snapshot:
    """One refresh frame of monitoring data."""

    timestamp: datetime
    article_status: dict[str, int]
    vak_completed: int
    discovered: int
    completed: int
    last_page: int
    queue_depth: dict[str, int]
    dlq_depth: int
    recent_articles: list[tuple[str, str, str, int | None]]


@dataclass
class _History:
    """Sliding window of (timestamp, completed_count) for throughput calc."""

    points: list[tuple[float, int]] = field(default_factory=list)

    def push(self, completed: int) -> None:
        now = time.monotonic()
        self.points.append((now, completed))
        # Keep last 5 minutes.
        cutoff = now - 300
        self.points = [(t, c) for t, c in self.points if t >= cutoff]

    def rate_per_min(self, window_s: float = 60.0) -> float:
        if len(self.points) < 2:
            return 0.0
        now = time.monotonic()
        target = now - window_s
        baseline = next((c for t, c in self.points if t >= target), self.points[0][1])
        delta = self.points[-1][1] - baseline
        return max(0.0, delta * 60.0 / window_s)


async def _collect(qmgr: QueueManager) -> Snapshot:
    """One DB+Redis read pass → :class:`Snapshot`."""
    async with session_factory()() as session:
        status_rows = await session.execute(text(
            'SELECT status, COUNT(*) FROM "scraper".articles GROUP BY status'
        ))
        status = {row[0]: int(row[1]) for row in status_rows}
        vak_done = await session.execute(text(
            "SELECT COUNT(*) FROM \"scraper\".articles WHERE is_vak=true AND status='complete'"
        ))
        ckpt = await session.execute(text(
            'SELECT last_page, discovered_cnt, completed_cnt FROM "scraper".crawl_checkpoints LIMIT 1'
        ))
        ckpt_row = ckpt.first()
        recent = await session.execute(text(
            "SELECT slug, title, status, year FROM \"scraper\".articles "
            "ORDER BY updated_at DESC LIMIT 8"
        ))
    queue_depth = {kind.value: await qmgr.depth(kind) for kind in TaskKind}
    dlq = await qmgr._client.xlen("scraper:q:dlq")   # type: ignore[attr-defined]  # noqa: SLF001
    return Snapshot(
        timestamp=datetime.now(),
        article_status=status,
        vak_completed=int(vak_done.scalar() or 0),
        discovered=int(ckpt_row[1]) if ckpt_row else 0,
        completed=int(ckpt_row[2]) if ckpt_row else 0,
        last_page=int(ckpt_row[0]) if ckpt_row else 0,
        queue_depth=queue_depth,
        dlq_depth=int(dlq),
        recent_articles=[(r[0], r[1] or "", r[2], r[3]) for r in recent],
    )


def _render(snap: Snapshot, history: _History) -> Panel:
    """Compose the rich Panel for one snapshot."""
    history.push(snap.vak_completed)

    header = Text(
        f"CyberLeninka scraper · live · {snap.timestamp:%H:%M:%S}    "
        f"throughput: {history.rate_per_min(60):.1f}/min (last 60s), "
        f"{history.rate_per_min(300):.1f}/min (5m)",
        style="bold cyan",
    )

    status_table = Table(title="Articles", show_header=True, header_style="bold")
    status_table.add_column("status", justify="left")
    status_table.add_column("count", justify="right")
    for st in ("complete", "fulltext", "metadata", "failed", "pending"):
        status_table.add_row(st, str(snap.article_status.get(st, 0)))
    status_table.add_row("[bold green]ВАК complete[/bold green]", f"[bold green]{snap.vak_completed}[/bold green]")

    progress_table = Table(title="Crawl progress", show_header=False)
    progress_table.add_column("k")
    progress_table.add_column("v")
    progress_table.add_row("last_page", str(snap.last_page))
    progress_table.add_row("discovered", str(snap.discovered))
    progress_table.add_row("completed (cp)", str(snap.completed))

    queue_table = Table(title="Queue depth", show_header=True, header_style="bold")
    queue_table.add_column("stream")
    queue_table.add_column("depth", justify="right")
    for k, d in snap.queue_depth.items():
        queue_table.add_row(k, str(d))
    queue_table.add_row("[red]dlq[/red]", f"[red]{snap.dlq_depth}[/red]")

    recent_table = Table(title="Recently updated articles", show_header=True, header_style="bold")
    recent_table.add_column("status", width=10)
    recent_table.add_column("year", width=4)
    recent_table.add_column("title", overflow="ellipsis", no_wrap=True)
    for slug, title, st, year in snap.recent_articles:
        color = {"complete": "green", "failed": "red", "fulltext": "yellow", "metadata": "cyan"}.get(st, "white")
        recent_table.add_row(f"[{color}]{st}[/{color}]", str(year or ""), title or slug)

    top = Table.grid(expand=True)
    top.add_column()
    top.add_column()
    top.add_column()
    top.add_row(status_table, progress_table, queue_table)
    return Panel(Group(header, top, recent_table), border_style="blue")


async def run_watch(refresh_s: float = 1.0) -> None:
    """Render the live dashboard until Ctrl-C."""
    console = Console()
    redis_client = build_client()
    qmgr = QueueManager(redis_client)
    history = _History()
    try:
        with Live(console=console, refresh_per_second=2, screen=False) as live:
            while True:
                snap = await _collect(qmgr)
                live.update(_render(snap, history))
                await asyncio.sleep(refresh_s)
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    finally:
        await redis_client.aclose()
