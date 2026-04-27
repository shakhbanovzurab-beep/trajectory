"""ARQ-based background workers.

See ``arq_worker.py`` for the worker entry point and ``queue.py`` for the
enqueue facade used by API handlers. Cron jobs currently live in the legacy
APScheduler-based ``worker.py`` at the repo root; they'll migrate here in a
follow-up PR so the plaintext APScheduler path can be deleted.
"""
