from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    """Written once and never changed. Labels are copied so they outlive the record."""

    organization = models.ForeignKey("access.Organization", models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, models.PROTECT)
    action = models.CharField(max_length=40)
    record_type = models.CharField(max_length=40)
    record_id = models.CharField(max_length=40)
    record_label = models.CharField(max_length=255)
    before = models.JSONField(null=True)
    after = models.JSONField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-id"]
        indexes = [models.Index(fields=["organization", "-id"])]

    def save(self, *args, **kwargs):
        if self.pk:
            raise TypeError("Audit entries can't be changed.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise TypeError("Audit entries can't be deleted.")
