from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps

from django.db import transaction

JASPER_DB = "jasper"
_active = ContextVar("jasper_scenario", default=False)


def in_jasper():
    return _active.get()


@contextmanager
def jasper_database():
    token = _active.set(True)
    try:
        yield
    finally:
        _active.reset(token)


class ScenarioRouter:
    def db_for_read(self, model, **hints):
        return JASPER_DB if in_jasper() else None

    db_for_write = db_for_read


def atomic_for_resident_data(function):
    """Keep nested writes on the same connection as the routed household/aid models."""
    @wraps(function)
    def wrapped(*args, **kwargs):
        with transaction.atomic(using=JASPER_DB if in_jasper() else "default"):
            return function(*args, **kwargs)
    return wrapped
