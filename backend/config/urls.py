from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def root(request):
    return JsonResponse({"name": "Real Social API", "health": "/api/health/", "admin": "/admin/"})


urlpatterns = [
    path("", root),
    path("admin/", admin.site.urls),
    path("api/", include("accounts.urls")),
    path("api/", include("social.urls")),
]

# Serves locally saved photos when Cloudinary is not configured (development only)
if not settings.CLOUDINARY_URL:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
