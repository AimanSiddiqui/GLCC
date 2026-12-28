from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import connection, transaction
from django.db.models import Count
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from audit.services import record
from common.views import OrgViewSet

from . import services
from .catalogue import MODULES
from .docs import LoginForm, ModuleInfo, NewPasswordForm, OwnPasswordForm, SessionInfo
from .models import Department, Membership, Role
from .permissions import IsMember
from .serializers import (
    DepartmentSerializer, MemberSerializer, RoleSerializer, permission_map,
)
from .services import current_membership


def session_data(user):
    member = current_membership(user) if user.is_authenticated else None
    if member is None:
        return {"authenticated": False}
    return {
        "authenticated": True,
        "user": {"name": user.name, "email": user.email},
        "organization": {
            "name": member.organization.name,
            "base_currency": member.organization.base_currency,
        },
        "role": member.role.name,
        "permissions": permission_map(member.role.permission_set()),
    }


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses=SessionInfo)
    def get(self, request):
        return Response(session_data(request.user))


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    @extend_schema(request=LoginForm, responses=SessionInfo)
    def post(self, request):
        email, password = request.data.get("email"), request.data.get("password")
        user = None
        if isinstance(email, str) and isinstance(password, str):
            user = authenticate(request, username=email, password=password)
        member = current_membership(user) if user else None
        if member is None:
            raise ValidationError({"detail": "The email or password is not correct."})
        login(request, user)
        record(member, "signed in", user)
        return Response(session_data(user))


class LogoutView(APIView):
    permission_classes = [IsMember]

    @extend_schema(request=None, responses=SessionInfo)
    def post(self, request):
        logout(request)
        return Response({"authenticated": False})


class OwnPasswordView(APIView):
    permission_classes = [IsMember]

    @extend_schema(request=OwnPasswordForm, responses={204: None})
    def post(self, request):
        current, new = request.data.get("current"), request.data.get("password")
        if not isinstance(current, str) or not request.user.check_password(current):
            raise ValidationError({"current": ["This is not your current password."]})
        if not isinstance(new, str):
            raise ValidationError({"password": ["Enter a new password."]})
        with transaction.atomic():
            services.set_password(request.user, new)
            record(request.membership, "changed own password", request.user)
        update_session_auth_hash(request, request.user)
        return Response(status=204)


class HealthView(APIView):
    """For whatever watches the server: answers only while the database does."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses=inline_serializer("Health", {"ok": serializers.BooleanField()}))
    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return Response({"ok": True})


class CatalogueView(APIView):
    module = "users"

    @extend_schema(responses=ModuleInfo(many=True))
    def get(self, request):
        return Response(
            [{"module": m, "label": label, "actions": a} for m, (label, a) in MODULES.items()]
        )


class DepartmentViewSet(OrgViewSet):
    module = "users"
    queryset = Department.objects.annotate(member_count=Count("memberships")).order_by("code")
    serializer_class = DepartmentSerializer
    search = ("code", "name")
    not_logged = {"id", "member_count"}

    def create_record(self, data):
        return services.save_department(Department(organization=self.org), data)

    def update_record(self, obj, data):
        return services.save_department(obj, data)

    def delete_record(self, obj):
        services.delete_department(obj)


class RoleViewSet(OrgViewSet):
    module = "users"
    queryset = Role.objects.annotate(member_count=Count("memberships")).prefetch_related(
        "permissions"
    ).order_by("-is_system", "name")
    serializer_class = RoleSerializer
    search = ("name",)
    not_logged = {"id", "member_count"}

    def create_record(self, data):
        return services.create_role(self.request.membership, **data)

    def update_record(self, obj, data):
        return services.change_role(self.request.membership, obj, **data)

    def delete_record(self, obj):
        services.delete_role(self.request.membership, obj)


class MemberViewSet(OrgViewSet):
    module = "users"
    queryset = Membership.objects.select_related("user", "role", "department")
    serializer_class = MemberSerializer
    search = ("user__name", "user__email", "role__name", "department__name")
    not_logged = {"id", "is_self"}

    def create_record(self, data):
        return services.add_member(self.request.membership, **data.pop("user"), **data)

    def update_record(self, obj, data):
        details = data.pop("user", {})
        if "name" in details:
            data["name"] = details["name"]
        return services.change_member(self.request.membership, obj, **data)

    def delete_record(self, obj):
        services.remove_member(self.request.membership, obj)

    @extend_schema(request=NewPasswordForm, responses={204: None})
    @action(detail=True, methods=["post"])
    def password(self, request, pk=None):
        member, new = self.get_object(), request.data.get("password")
        if not isinstance(new, str):
            raise ValidationError({"password": ["Enter a new password."]})
        with transaction.atomic():
            services.reset_password(request.membership, member, new)
            self.log("reset password", member)
        return Response(status=204)
