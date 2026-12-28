"""The shapes that the API description shows for views without a serializer of their own."""

from rest_framework import serializers

from .serializers import PermissionsField


class PersonInfo(serializers.Serializer):
    name = serializers.CharField()
    email = serializers.EmailField()


class OrganizationInfo(serializers.Serializer):
    name = serializers.CharField()
    base_currency = serializers.CharField()


class SessionInfo(serializers.Serializer):
    authenticated = serializers.BooleanField(help_text="The rest is only there when signed in.")
    user = PersonInfo(required=False)
    organization = OrganizationInfo(required=False)
    role = serializers.CharField(required=False)
    permissions = PermissionsField(required=False)


class LoginForm(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField()


class NewPasswordForm(serializers.Serializer):
    password = serializers.CharField()


class OwnPasswordForm(NewPasswordForm):
    current = serializers.CharField()


class ModuleInfo(serializers.Serializer):
    module = serializers.CharField()
    label = serializers.CharField()
    actions = serializers.ListField(child=serializers.CharField())
