"""Optional real SMS through Twilio's REST API (stdlib only).

Real delivery is OFF unless every setting below is present. Even then the app only ever texts SMS_REAL_TEST_NUMBER
(the demo operator's own phone); the seeded residents have fake numbers and are never contacted.

  TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN
  TWILIO_FROM_NUMBER  or  TWILIO_MESSAGING_SERVICE_SID
  SMS_REAL_TEST_NUMBER  (E.164, e.g. +15555550123)
"""
import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request

TIMEOUT_SECONDS = 15


def real_config():
    env = os.environ.get
    sid, token = env("TWILIO_ACCOUNT_SID", "").strip(), env("TWILIO_AUTH_TOKEN", "").strip()
    sender = env("TWILIO_FROM_NUMBER", "").strip()
    service = env("TWILIO_MESSAGING_SERVICE_SID", "").strip()
    to = env("SMS_REAL_TEST_NUMBER", "").strip()
    if not (sid and token and to and (sender or service)):
        return None
    return {"sid": sid, "token": token, "from": sender, "service": service, "to": to}


def real_enabled():
    return real_config() is not None


def mask(number):
    return f"***{number[-4:]}" if number else ""


def send_real_test_sms(body):
    """Send `body` to the configured demo number. Returns (status, detail); never raises."""
    cfg = real_config()
    if cfg is None:
        return "mock", ""
    fields = {"To": cfg["to"], "Body": body}
    fields["MessagingServiceSid" if cfg["service"] else "From"] = cfg["service"] or cfg["from"]
    request = urllib.request.Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{cfg['sid']}/Messages.json",
        data=urllib.parse.urlencode(fields).encode(),
        method="POST",
    )
    auth = base64.b64encode(f"{cfg['sid']}:{cfg['token']}".encode()).decode()
    request.add_header("Authorization", f"Basic {auth}")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            payload = json.loads(response.read() or b"{}")
        return "sent", f"Twilio status: {payload.get('status', 'queued')}"
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read()).get("message") or f"HTTP {e.code}"
        except Exception:
            detail = f"HTTP {e.code}"
        return "failed", f"Twilio error: {detail}"
    except Exception as e:
        return "failed", f"Could not reach Twilio: {e.__class__.__name__}"
