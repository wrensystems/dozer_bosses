"""Per-feed snapshots, with independent refresh and retry intervals."""
from datetime import datetime, timedelta, timezone
from threading import Lock

from django.core.cache import cache

from . import alerts, orders, wildfires
from .upstream import FeedError, Reader, iso, parse_time

POLL = timedelta(minutes=5)
RETRY = timedelta(minutes=2)
RETENTION = timedelta(hours=6)
SOURCE = {
    "wildfires": ("Government of Alberta · Alberta Wildfire", wildfires.SOURCE_URL),
    "perimeters": ("Government of Alberta · Alberta Wildfire", wildfires.SOURCE_URL),
    "orders": ("Alberta Emergency Management Agency", orders.SOURCE_URL),
    "alerts": ("Government of Alberta · Alberta Emergency Alert", alerts.SOURCE_URL),
}
locks = {name: Lock() for name in SOURCE}


def now():
    return datetime.now(timezone.utc)


def refresh(name, timestamp):
    reader = Reader()
    if name == "alerts":
        return alerts.collect(reader, timestamp)
    if name == "orders":
        return orders.collect(reader)
    features = []
    for layer in wildfires.LAYERS[name]:
        features.extend(wildfires.layer_features(reader, layer))
    return features, None


def in_effect(properties, stamp):
    start, end = properties.get("observed_at"), properties.get("expires_at")
    return (not start or parse_time(start) <= stamp) and (not end or stamp < parse_time(end))


def snapshot(name):
    key = f"map:official:v2:{name}"
    with locks[name]:
        stamp = now()
        data = cache.get(key) or {}
        recent = data.get("checked")
        state = "cached"
        if not recent or stamp - recent >= (RETRY if data.get("failed") else POLL):
            try:
                features, published = refresh(name, stamp)
                data = {"features": features, "retrieved": now(), "published": published}
                state = "fresh"
            except FeedError:
                data["failed"] = True
            data["checked"] = now()
            cache.set(key, data, int((RETENTION + RETRY).total_seconds()))
        retrieved = data.get("retrieved")
        stamp = now()
        old_index = bool(data.get("published") and stamp - parse_time(data["published"]) >= RETENTION)
        if data.get("failed"):
            state = "stale" if retrieved and stamp - retrieved < RETENTION else "unavailable"
        elif old_index:
            state = "stale"
        features = data.get("features", []) if state != "unavailable" else []
        if name in {"orders", "alerts"}:
            features = [f for f in features if in_effect(f["properties"], stamp)]
        source, source_url = SOURCE[name]
        messages = {
            "stale": ("The latest check failed. Showing the last complete snapshot." if data.get("failed")
                      else "The publisher’s index is more than six hours old. Check the official source for updates."),
            "unavailable": "A current snapshot is unavailable. Check the official source for updates.",
        }
        return {
            "type": "FeatureCollection", "features": features, "state": state,
            "count": len(features) if state != "unavailable" else None,
            "checked_at": iso(data["checked"]), "retrieved_at": iso(retrieved) if retrieved else None,
            "source_updated_at": data.get("published"), "source": source, "source_url": source_url,
            "message": messages.get(state),
        }
