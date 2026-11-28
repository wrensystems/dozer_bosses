#!/usr/bin/env bash
# Sends the Jasper wildfire evacuation notice to all evacuees in the live app (what the evacuee app reads).
# Usage: scripts/send-notice.sh
# Env: API_BASE (default http://localhost:3000/api), NOTICE_SCOPE (live by default; jasper for the ?scenario=jasper-2024 exercise),
#      IC_USERNAME / IC_PASSWORD (default commander / commander12345 on localhost),
#      NOTICE_TITLE, NOTICE_REASON, NOTICE_MESSAGE to override the text.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

ic_login

payload="$(python3 - <<'PY'
import json, os
print(json.dumps({
    "title": os.environ.get("NOTICE_TITLE", "Wildfire evacuation order: Jasper National Park and the Town of Jasper, Alberta"),
    "reason": os.environ.get("NOTICE_REASON", "A fast-growing wildfire south of the Jasper townsite is being driven toward the community by strong winds. Everyone in Jasper and Jasper National Park is ordered to evacuate."),
    "message": os.environ.get("NOTICE_MESSAGE", "Bring identification, important documents, medication, pets and your emergency kit. Leave west on Highway 16 and follow directions from the Municipality of Jasper and Parks Canada."),
}))
PY
)"

out="$(mktemp)"; trap 'rm -f "$out"' EXIT
code="$(curl -sS -o "$out" -w '%{http_code}' -X POST "$API_BASE/admin/notices/" \
  -H "Authorization: Token $TOKEN" -H 'Content-Type: application/json' --data "$payload")"
if [ "$code" != "201" ]; then
  echo "Sending the notice failed (HTTP $code): $(cat "$out")" >&2
  exit 1
fi
python3 -c 'import json,sys;n=json.load(open(sys.argv[1]));print("Notice #%s sent (HTTP 201): active=%s, title=%s" % (n["id"], n["is_active"], n["title"]))' "$out"
if [ "${NOTICE_SCOPE:-live}" = "live" ]; then
  echo "Evacuees can open /evacuation."
else
  echo "Open /evacuation?scenario=jasper-2024 for the exercise check-in."
fi
echo "Run scripts/reset-notice.sh with the same settings to end the notice."
