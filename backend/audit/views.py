from rest_framework import mixins, serializers, viewsets

from .models import AuditLog


class AuditSerializer(serializers.ModelSerializer):
    user = serializers.CharField(source="user.email")

    class Meta:
        model = AuditLog
        fields = [
            "id", "created_at", "user", "action", "record_type", "record_id",
            "record_label", "before", "after",
        ]


class AuditViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    module = "audit"
    serializer_class = AuditSerializer

    def get_queryset(self):
        return AuditLog.objects.filter(
            organization=self.request.membership.organization
        ).select_related("user")
