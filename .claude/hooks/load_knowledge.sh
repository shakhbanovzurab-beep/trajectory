#!/usr/bin/env bash
# SessionStart hook — подмешивает в контекст новой сессии:
#   1) сегодняшнюю дату
#   2) индекс скомпилированных знаний (knowledge/index.md)
#   3) последний daily-лог (knowledge/daily/<latest>.md)
#   4) лог компиляций памяти (knowledge/log.md, последние 20 строк)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

echo "## Today"
date +"%A, %B %-d, %Y"
echo

if [[ -f knowledge/index.md ]]; then
  echo "---"
  echo
  echo "## Knowledge Base Index"
  echo
  cat knowledge/index.md
  echo
fi

LATEST_DAILY="$(ls -1t knowledge/daily/*.md 2>/dev/null | head -n1 || true)"
if [[ -n "${LATEST_DAILY:-}" ]]; then
  echo "---"
  echo
  echo "## Latest Daily ($(basename "$LATEST_DAILY" .md))"
  echo
  cat "$LATEST_DAILY"
  echo
fi

if [[ -f knowledge/log.md ]]; then
  echo "---"
  echo
  echo "## Recent Memory Compilations"
  echo
  tail -n 20 knowledge/log.md
  echo
fi
