"""Where the business rules meet the web."""

from decimal import Decimal

from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.views import exception_handler

from .errors import Conflict, NotAllowed, RuleError


class ConflictResponse(APIException):
    status_code = status.HTTP_409_CONFLICT


def handle_error(error, context):
    if isinstance(error, NotAllowed):
        error = PermissionDenied(str(error))
    elif isinstance(error, Conflict):
        error = ConflictResponse(str(error))
    elif isinstance(error, RuleError):
        # Same shape as a refused form: a list for each field, plain text for `detail`.
        error = ValidationError({
            field: message if field == "detail" or isinstance(message, list) else [message]
            for field, message in error.errors.items()
        })
    return exception_handler(error, context)


def exact(value):
    """Amounts travel as text. As JSON numbers they would turn into inexact floats."""
    if isinstance(value, Decimal):
        return f"{value:.2f}"
    if isinstance(value, dict):
        return {k: exact(v) for k, v in value.items()}
    if isinstance(value, list):
        return [exact(v) for v in value]
    return value
