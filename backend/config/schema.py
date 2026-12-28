"""How the API describes itself. `manage.py spectacular` writes it to docs/openapi.yaml."""

from inspect import getdoc

from drf_spectacular.authentication import SessionScheme
from drf_spectacular.openapi import AutoSchema
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter

from access.permissions import ModulePermission


class SessionAuthScheme(SessionScheme):
    target_class = "access.permissions.SessionAuth"


class Schema(AutoSchema):
    """Reads the search and the access that an address needs from the code itself."""

    def get_tags(self):
        return [getattr(self.view, "module", None) or "session"]

    def get_override_parameters(self):
        if getattr(self.view, "action", None) == "list" and getattr(self.view, "search", None):
            return [OpenApiParameter("q", str, description="Only rows that contain this text.")]
        return []

    def get_description(self):
        text, kind = super().get_description() or "", type(self.view)
        if kind.__doc__ is None and text == getdoc(kind):
            text = ""  # taken from the base class, where it speaks to developers
        if not any(isinstance(p, ModulePermission) for p in self.view.get_permissions()):
            return text
        action = ModulePermission.needed(self.view, self.method)
        return f"{text}\n\nNeeds **{action}** access to **{self.view.module}**.".strip()


class ReportSchema(Schema):
    """Every report has the same shape of view: a query, then figures or a PDF."""

    def get_override_parameters(self):
        return [self.view.query] if self.view.query else []

    def get_response_serializers(self):
        if self.view.pdf:
            return {(200, "application/pdf"): OpenApiTypes.BINARY}
        return {200: OpenApiTypes.OBJECT}
