from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("members", views.MemberViewSet)
router.register("roles", views.RoleViewSet)
router.register("departments", views.DepartmentViewSet)

urlpatterns = [
    path("health/", views.HealthView.as_view()),
    path("auth/session/", views.SessionView.as_view()),
    path("auth/login/", views.LoginView.as_view()),
    path("auth/logout/", views.LogoutView.as_view()),
    path("auth/password/", views.OwnPasswordView.as_view()),
    path("permissions/", views.CatalogueView.as_view()),
    *router.urls,
]
