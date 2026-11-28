from django.urls import include, path
from django.urls.resolvers import URLPattern

from apps.accounts.urls import urlpatterns as account_patterns
from apps.evacuation.urls import resident_patterns, router
from apps.mutual_aid.urls import urlpatterns as aid_patterns
from .scenario import scenario_view
from .views import DemoRequestDetailView, reset, scenario

app_name = "jasper"


def scoped(pattern):
    view = DemoRequestDetailView.as_view() if pattern.name == "request-detail" else pattern.callback
    return URLPattern(pattern.pattern, scenario_view(view), pattern.default_args, pattern.name)


urlpatterns = [
    path("scenario/", scenario_view(scenario), name="scenario"),
    path("reset/", scenario_view(reset), name="reset"),
    path("auth/", include([scoped(pattern) for pattern in account_patterns])),
    *(scoped(pattern) for pattern in [*resident_patterns, *router.urls, *aid_patterns]),
]
