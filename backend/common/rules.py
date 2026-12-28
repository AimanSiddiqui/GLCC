"""Small helpers that the services of every module share."""

from .errors import RuleError


def check_unique(obj, field, value, message):
    """`obj` may be new. Letter case makes no difference."""
    same = type(obj).objects.filter(
        organization=obj.organization, **{f"{field}__iexact": value}
    ).exclude(pk=obj.pk)
    if same.exists():
        raise RuleError(**{field: message})


def store(obj, data):
    for field, value in data.items():
        setattr(obj, field, value)
    obj.save()
    return obj
