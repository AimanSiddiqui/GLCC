from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models.functions import Lower


class UserManager(BaseUserManager):
    def create_user(self, email, name, password):
        user = self.model(email=email.strip().lower(), name=name)
        user.set_password(password)
        user.save()
        return user

    def get_by_natural_key(self, email):
        return self.get(email=email.strip().lower())


class User(AbstractBaseUser):
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    def __str__(self):
        return self.email


class Organization(models.Model):
    name = models.CharField(max_length=120)
    base_currency = models.CharField(max_length=3)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name

    def lock(self):
        """Everyone else's changes wait until this transaction ends."""
        Organization.objects.select_for_update(no_key=True).get(pk=self.pk)


class Department(models.Model):
    organization = models.ForeignKey(Organization, models.CASCADE, related_name="departments")
    code = models.CharField(max_length=20)
    name = models.CharField(max_length=120)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint("organization", Lower("code"), name="department_code_per_org")
        ]

    def __str__(self):
        return f"{self.code} {self.name}"


class Role(models.Model):
    organization = models.ForeignKey(Organization, models.CASCADE, related_name="roles")
    name = models.CharField(max_length=60)
    # The built-in Admin role. It always has every permission and can't be changed.
    is_system = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_system", "name"]
        constraints = [
            models.UniqueConstraint("organization", Lower("name"), name="role_name_per_org")
        ]

    def __str__(self):
        return self.name

    def permission_set(self):
        return {(p.module, p.action) for p in self.permissions.all()}

    def set_permissions(self, wanted):
        self.permissions.all().delete()
        RolePermission.objects.bulk_create(
            RolePermission(role=self, module=m, action=a) for m, a in sorted(wanted)
        )
        self._prefetched_objects_cache = {}


class RolePermission(models.Model):
    role = models.ForeignKey(Role, models.CASCADE, related_name="permissions")
    module = models.CharField(max_length=30)
    action = models.CharField(max_length=10)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["role", "module", "action"], name="permission_once")
        ]


class Membership(models.Model):
    """A user's place in one organization. Permissions come only from the role."""

    user = models.ForeignKey(User, models.CASCADE, related_name="memberships")
    organization = models.ForeignKey(Organization, models.CASCADE, related_name="memberships")
    role = models.ForeignKey(Role, models.PROTECT, related_name="memberships")
    department = models.ForeignKey(
        Department, models.PROTECT, null=True, blank=True, related_name="memberships"
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["user__name", "id"]
        constraints = [
            models.UniqueConstraint(fields=["user", "organization"], name="one_membership_per_org")
        ]

    def __str__(self):
        return self.user.email

    def can(self, module, action):
        return (module, action) in self.role.permission_set()
