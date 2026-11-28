# Shared helpers for the notice scripts (sourced, not run directly).
case "${NOTICE_SCOPE:-live}" in
  jasper)
    API_BASE="${API_BASE:-http://localhost:3000/api}"
    API_BASE="${API_BASE%/}"
    case "$API_BASE" in
      */api/demo/jasper) ;;
      *) API_BASE="$API_BASE/demo/jasper" ;;
    esac
    IC_USERNAME="${IC_USERNAME:-jasper-commander}"
    IC_PASSWORD="${IC_PASSWORD:-jasper-exercise}"
    ;;
  live)
    # Same scope the evacuee app reads (no ?scenario param). Local stacks get the seeded dev Incident Commander.
    API_BASE="${API_BASE:-http://localhost:3000/api}"
    case "$API_BASE" in
      http://localhost:*|http://127.0.0.1:*)
        IC_USERNAME="${IC_USERNAME:-commander}"
        IC_PASSWORD="${IC_PASSWORD:-commander12345}" ;;
      *)
        : "${IC_USERNAME:?Set IC_USERNAME to the live Incident Commander username}"
        : "${IC_PASSWORD:?Set IC_PASSWORD to the live Incident Commander password}" ;;
    esac
    API_BASE="${API_BASE%/}"
    ;;
  *) echo "NOTICE_SCOPE must be jasper or live." >&2; exit 1 ;;
esac

# Logs in as the Incident Commander and sets TOKEN.
ic_login() {
  local body code
  body="$(mktemp)"
  code="$(IC_USERNAME="$IC_USERNAME" IC_PASSWORD="$IC_PASSWORD" python3 -c \
    'import json,os;print(json.dumps({"username":os.environ["IC_USERNAME"],"password":os.environ["IC_PASSWORD"]}))' \
    | curl -sS -o "$body" -w '%{http_code}' -X POST "$API_BASE/auth/login/" \
        -H 'Content-Type: application/json' --data @-)" || { echo "Could not reach $API_BASE (is the stack running?)" >&2; rm -f "$body"; exit 1; }
  if [ "$code" != "200" ]; then
    echo "Login failed as '$IC_USERNAME' (HTTP $code): $(cat "$body")" >&2
    rm -f "$body"; exit 1
  fi
  TOKEN="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["token"])' "$body")"
  rm -f "$body"
  echo "Logged in as $IC_USERNAME (HTTP $code)"
}
