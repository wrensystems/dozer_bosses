from django.urls import path

from apps.evacuation.urls import resident_patterns
from apps.mutual_aid.urls import urlpatterns as aid_patterns

from .scenario import scenario_view
from .views import DemoRequestDetailView, reset, scenario

app_name = "jasper"

urlpatterns = [
    path("scenario/", scenario_view(scenario), name="scenario"),
    path("reset/", scenario_view(reset), name="reset"),
]
for pattern in [*resident_patterns, *aid_patterns]:
    view = DemoRequestDetailView.as_view() if pattern.name == "request-detail" else pattern.callback
    urlpatterns.append(path(str(pattern.pattern), scenario_view(view), name=pattern.name))
