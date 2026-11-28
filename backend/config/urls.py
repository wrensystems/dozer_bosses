from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/demo/jasper/", include("apps.jasper.urls")),
    path("api/map/", include("apps.mapping.urls")),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/", include("apps.evacuation.urls")),
    path("api/", include("apps.mutual_aid.urls")),
]
