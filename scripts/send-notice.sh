#!/usr/bin/env bash
# Emulates the Incident Commander sending the Jasper wildfire evacuation notice to all evacuees.
# Usage: scripts/send-notice.sh
# Env: API_BASE (default http://localhost:3000/api; dev: http://localhost:5173/api or http://localhost:8000/api),
#      IC_USERNAME / IC_PASSWORD (default commander / commander12345),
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
echo "Evacuees will be taken to /evacuation. Run scripts/reset-notice.sh to end it."
