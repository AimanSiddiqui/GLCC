from .models import AuditLog


def record(member, action, obj, before=None, after=None):
    return AuditLog.objects.create(
        organization=member.organization, user=member.user, action=action,
        record_type=obj._meta.verbose_name, record_id=str(obj.pk), record_label=str(obj)[:255],
        before=before, after=after,
    )
