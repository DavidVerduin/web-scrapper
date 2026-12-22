#!/usr/bin/env bash
# Hook opcional (PostToolUse sobre Bash): si la salida parece un log de docker/jellyfin, deja solo ERROR/WARN.
# Uso manual: docker logs X 2>&1 | .claude/hooks/filter-logs.sh
grep -iE '\b(error|warn(ing)?|fatal|exception)\b' | tail -n "${MAX_LINES:-50}"
