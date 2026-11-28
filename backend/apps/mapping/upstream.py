"""Bounded HTTPS reads from the two public provincial services."""
import json
import math
from datetime import datetime, timezone
from http.client import HTTPException
from time import monotonic
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener


class FeedError(ValueError):
    """The upstream reply cannot support a complete snapshot."""


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Reader:
    def __init__(self):
        self.deadline = monotonic() + 18
        self.remaining = 16 * 1024 * 1024
        self.requests_left = 100
        self.opener = build_opener(NoRedirects())

    def read(self, url):
        seconds = self.deadline - monotonic()
        if seconds <= 0 or self.requests_left <= 0:
            raise FeedError("Refresh budget exhausted")
        self.requests_left -= 1
        request = Request(url, headers={"User-Agent": "AlbertaPreparednessMap/1.0 (public map feeds)"})
        try:
            with self.opener.open(request, timeout=min(4, seconds)) as response:
                if response.status != 200:
                    raise FeedError("Incomplete upstream response")
                body = bytearray()
                while monotonic() < self.deadline:
                    chunk = response.read1(min(64 * 1024, self.remaining + 1))
                    if not chunk:
                        if response.length not in (None, 0):
                            raise FeedError("Incomplete response body")
                        return bytes(body)
                    self.remaining -= len(chunk)
                    if self.remaining < 0:
                        raise FeedError("Upstream response too large")
                    body.extend(chunk)
                raise FeedError("Refresh timed out")
        except (OSError, HTTPException) as exc:
            raise FeedError("Official source unavailable") from exc

    def json(self, url, params):
        try:
            data = json.loads(self.read(f"{url}?{urlencode(params)}"))
        except (UnicodeError, ValueError, RecursionError) as exc:
            raise FeedError("Invalid JSON response") from exc
        if not isinstance(data, dict) or "error" in data:
            raise FeedError("Invalid query response")
        return data


def iso(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_time(value):
    try:
        result = datetime.fromisoformat(value)
        if result.tzinfo is None:
            raise FeedError("Missing UTC offset")
        return result.astimezone(timezone.utc)
    except (TypeError, ValueError, OverflowError) as exc:
        raise FeedError("Invalid timestamp") from exc


def validate_position(position):
    if not isinstance(position, (list, tuple)) or len(position) != 2:
        raise FeedError("Expected a two-dimensional position")
    if not all(type(n) in (int, float) and math.isfinite(n) for n in position):
        raise FeedError("Invalid coordinates")
    lon, lat = position
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        raise FeedError("Invalid WGS84 position")


def validate_ring(ring):
    if not isinstance(ring, list) or len(ring) < 4 or ring[0] != ring[-1]:
        raise FeedError("Invalid polygon ring")
    for position in ring:
        validate_position(position)
    if len({tuple(p) for p in ring}) < 3:
        raise FeedError("Collapsed polygon ring")
