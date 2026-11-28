#!/usr/bin/env bash
# Ends every active notice in the live app by default.
# Usage: scripts/reset-notice.sh
# Env: API_BASE (default http://localhost:3000/api), NOTICE_SCOPE (live by default; jasper for the ?scenario=jasper-2024 exercise),
#      IC_USERNAME / IC_PASSWORD (default commander / commander12345 on localhost).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

ic_login

out="$(mktemp)"; trap 'rm -f "$out"' EXIT
ids=""
url="$API_BASE/admin/notices/"
# Follows DRF pagination ("next") if enabled; plain lists work too.
while [ -n "$url" ]; do
  code="$(curl -sS -o "$out" -w '%{http_code}' "$url" -H "Authorization: Token $TOKEN")"
  if [ "$code" != "200" ]; then echo "Listing notices failed (HTTP $code): $(cat "$out")" >&2; exit 1; fi
  page="$(python3 - "$out" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
rows = d["results"] if isinstance(d, dict) else d
print(" ".join(str(n["id"]) for n in rows if n.get("is_active")))
print(d.get("next") or "" if isinstance(d, dict) else "")
PY
)"
  ids="$ids $(echo "$page" | sed -n 1p)"
  url="$(echo "$page" | sed -n 2p)"
done

count=0
for id in $ids; do
  code="$(curl -sS -o "$out" -w '%{http_code}' -X POST "$API_BASE/admin/notices/$id/deactivate/" -H "Authorization: Token $TOKEN")"
  if [ "$code" != "200" ]; then echo "Ending notice #$id failed (HTTP $code): $(cat "$out")" >&2; exit 1; fi
  echo "Notice #$id ended (HTTP $code)"
  count=$((count + 1))
done
echo "Done: $count active notice(s) ended."
