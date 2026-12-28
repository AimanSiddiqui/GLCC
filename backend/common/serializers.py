from rest_framework import serializers


class OrgField(serializers.PrimaryKeyRelatedField):
    """A link that only accepts records of the user's own organization."""

    def get_queryset(self):
        org = self.context["request"].membership.organization
        return super().get_queryset().filter(organization=org)
