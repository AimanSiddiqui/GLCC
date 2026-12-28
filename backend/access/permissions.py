from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import BasePermission

from .catalogue import DELETE, READ, WRITE
from .services import current_membership

ACTION_FOR_METHOD = {
    "GET": READ, "HEAD": READ, "OPTIONS": READ,
    "POST": WRITE, "PATCH": WRITE, "PUT": WRITE, "DELETE": DELETE,
}


class SessionAuth(SessionAuthentication):
    """Answers 401, not 403, when signed out, so the client can tell the two apart."""

    def authenticate_header(self, request):
        return "Session"


class IsMember(BasePermission):
    """Signed in, with an active place in an organization."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        request.membership = current_membership(request.user)
        return request.membership is not None


class ModulePermission(IsMember):
    """Checks the role against the view's `module`. A view without one is refused."""

    @staticmethod
    def needed(view, method):
        return getattr(view, "required_action", None) or ACTION_FOR_METHOD.get(method)

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        module, action = getattr(view, "module", None), self.needed(view, request.method)
        return bool(module and action and request.membership.can(module, action))
