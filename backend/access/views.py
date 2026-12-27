from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import connection, transaction
from django.db.models import Count, Q
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from audit.services import record

from .catalogue import MODULES
from .models import Department, Membership, Organization, Role
from .permissions import IsMember
from .serializers import (
    DepartmentSerializer, MemberSerializer, RoleSerializer, check_password_rules, permission_map,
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

    def get(self, request):
        return Response(session_data(request.user))


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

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

    def post(self, request):
        logout(request)
        return Response({"authenticated": False})


class OwnPasswordView(APIView):
    permission_classes = [IsMember]

    def post(self, request):
        current, new = request.data.get("current"), request.data.get("password")
        if not isinstance(current, str) or not request.user.check_password(current):
            raise ValidationError({"current": ["This is not your current password."]})
        if not isinstance(new, str):
            raise ValidationError({"password": ["Enter a new password."]})
        check_password_rules(new, request.user)
        with transaction.atomic():
            request.user.set_password(new)
            request.user.save(update_fields=["password"])
            record(request.membership, "changed own password", request.user)
        update_session_auth_hash(request, request.user)
        return Response(status=204)


class HealthView(APIView):
    """For whatever watches the server: answers only while the database does."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return Response({"ok": True})


class CatalogueView(APIView):
    module = "users"

    def get(self, request):
        return Response(
            [{"module": m, "label": label, "actions": a} for m, (label, a) in MODULES.items()]
        )


class OrgViewSet(viewsets.ModelViewSet):
    """Limits every query to the user's organization and logs every change."""

    module = "users"
    required_action = None  # an @action sets this when the method alone does not say enough
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    search = ()

    def get_queryset(self):
        rows = super().get_queryset().filter(organization=self.request.membership.organization)
        q = self.request.query_params.get("q", "").strip()
        if q and self.action == "list":
            match = Q()
            for field in self.search:
                match |= Q(**{f"{field}__icontains": q})
            rows = rows.filter(match)
        return rows

    @transaction.atomic
    def dispatch_write(self, handler, request, *args, **kwargs):
        # One change at a time per organization, so checks such as "last admin" hold.
        Organization.objects.select_for_update(no_key=True).get(pk=request.membership.organization_id)
        return handler(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        return self.dispatch_write(super().create, request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        return self.dispatch_write(super().partial_update, request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self.dispatch_write(super().destroy, request, *args, **kwargs)

    def snapshot(self, obj):
        data = dict(self.get_serializer(obj).data)
        for key in ("id", "member_count", "is_self"):
            data.pop(key, None)
        return data

    def check_change(self, obj, data):
        """Rules beyond the permission itself. `obj` is None on create, `data` on delete."""

    def perform_create(self, serializer):
        self.check_change(None, serializer.validated_data)
        obj = serializer.save()
        record(self.request.membership, "created", obj, after=self.snapshot(obj))

    def perform_update(self, serializer):
        obj = serializer.instance
        self.check_change(obj, serializer.validated_data)
        before = self.snapshot(obj)
        obj = serializer.save()
        after = self.snapshot(obj)
        if before != after:
            record(self.request.membership, "updated", obj, before, after)

    def perform_destroy(self, obj):
        self.check_change(obj, None)
        record(self.request.membership, "deleted", obj, before=self.snapshot(obj))
        obj.delete()

    def require_within_own(self, permissions):
        """Nobody can hand out, or take over, more access than they have."""
        if not permissions <= self.request.membership.role.permission_set():
            raise PermissionDenied("This role has access that you don't have yourself.")


class DepartmentViewSet(OrgViewSet):
    queryset = Department.objects.annotate(member_count=Count("memberships")).order_by("code")
    serializer_class = DepartmentSerializer
    search = ("code", "name")

    def check_change(self, obj, data):
        if data is None and obj.memberships.exists():
            raise ValidationError({"detail": "Move its users to another department first."})


class RoleViewSet(OrgViewSet):
    queryset = Role.objects.annotate(member_count=Count("memberships")).prefetch_related(
        "permissions"
    ).order_by("-is_system", "name")
    serializer_class = RoleSerializer
    search = ("name",)

    def check_change(self, obj, data):
        if obj and obj.is_system:
            raise ValidationError({"detail": "The built-in Admin role can't be changed."})
        if obj:
            self.require_within_own(obj.permission_set())
        if data is None:
            if obj.memberships.exists():
                raise ValidationError({"detail": "Give its users another role first."})
        else:
            self.require_within_own(data.get("permissions", set()))


class MemberViewSet(OrgViewSet):
    queryset = Membership.objects.select_related("user", "role", "department")
    serializer_class = MemberSerializer
    search = ("user__name", "user__email", "role__name", "department__name")

    def check_change(self, obj, data):
        if obj:
            self.require_within_own(obj.role.permission_set())
            loses_access = data is None or data.get("is_active") is False
            changes_role = data is not None and data.get("role", obj.role) != obj.role
            if obj.user_id == self.request.user.pk and (loses_access or changes_role):
                raise ValidationError(
                    {"detail": "You can't remove yourself or change your own role."}
                )
            if obj.role.is_system and obj.is_active and (loses_access or changes_role):
                others = Membership.objects.filter(
                    organization=obj.organization, role=obj.role, is_active=True
                ).exclude(pk=obj.pk)
                if not others.exists():
                    raise ValidationError({"detail": "Every organization needs an active Admin."})
        if data and "role" in data:
            self.require_within_own(data["role"].permission_set())

    @action(detail=True, methods=["post"])
    def password(self, request, pk=None):
        member = self.get_object()
        self.require_within_own(member.role.permission_set())
        if member.user_id == request.user.pk:
            raise ValidationError({"detail": "Use Change password for your own account."})
        if member.user.memberships.exclude(pk=member.pk).exists():
            raise PermissionDenied("This person also belongs to another organization.")
        new = request.data.get("password")
        if not isinstance(new, str):
            raise ValidationError({"password": ["Enter a new password."]})
        check_password_rules(new, member.user)
        with transaction.atomic():
            member.user.set_password(new)
            member.user.save(update_fields=["password"])
            record(request.membership, "reset password", member)
        return Response(status=204)
