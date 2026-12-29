#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --source "$ROOT" --no-git --redact --verbose --config "$ROOT/.gitleaks.toml"
  exit 0
fi

echo "gitleaks is not installed; running a conservative fallback scan."
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  DIFF="$(git diff --cached; git diff)"
else
  DIFF="$(grep -RInE 'sk-[A-Za-z0-9]{20,}|OPENAI_API_KEY=.+' --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next . || true)"
fi

if printf '%s' "$DIFF" | grep -E 'sk-[A-Za-z0-9_-]{20,}|BEGIN (RSA |OPENSSH )?PRIVATE KEY|OPENAI_API_KEY=.+' >/dev/null; then
  echo "Potential secret material found. Refusing to continue."
  exit 1
fi

echo "Fallback scan found no obvious secrets."
