from django.db import transaction
from django.db.models import Q
from rest_framework import viewsets

from audit.services import record


class OrgViewSet(viewsets.ModelViewSet):
    """Limits every query to the user's organization and logs every change.

    The rules live in the services. A view hands them the checked input through
    `create_record`, `update_record` and `delete_record`.
    """

    module = None  # names the module that guards the view; without one it stays closed
    required_action = None  # an @action sets this when the method alone does not say enough
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    search = ()
    not_logged = {"id"}

    @property
    def org(self):
        return self.request.membership.organization

    def get_queryset(self):
        rows = super().get_queryset().filter(organization=self.org)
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
        self.org.lock()
        return handler(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        return self.dispatch_write(super().create, request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        return self.dispatch_write(super().partial_update, request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        return self.dispatch_write(super().destroy, request, *args, **kwargs)

    def create_record(self, data):
        raise NotImplementedError

    def update_record(self, obj, data):
        raise NotImplementedError

    def delete_record(self, obj):
        raise NotImplementedError

    def snapshot(self, obj):
        return {k: v for k, v in self.get_serializer(obj).data.items() if k not in self.not_logged}

    def log(self, action, obj, before=None, after=None):
        record(self.request.membership, action, obj, before, after)

    def perform_create(self, serializer):
        obj = serializer.instance = self.create_record(serializer.validated_data)
        self.log("created", obj, after=self.snapshot(obj))

    def perform_update(self, serializer):
        before = self.snapshot(serializer.instance)
        obj = serializer.instance = self.update_record(
            serializer.instance, serializer.validated_data
        )
        after = self.snapshot(obj)
        if before != after:
            self.log("updated", obj, before, after)

    def perform_destroy(self, obj):
        # First, while it still has its id. A refusal by the rules takes this back as well.
        self.log("deleted", obj, before=self.snapshot(obj))
        self.delete_record(obj)
