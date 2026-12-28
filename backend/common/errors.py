"""What a business rule raises when it says no. These know nothing about the web.

`common.api.handle_error` turns them into answers of the API.
"""


class RuleError(Exception):
    """RuleError("A message") or, to point at fields, RuleError(code="A message")."""

    def __init__(self, message=None, **fields):
        self.errors = {"detail": message} if message else fields
        super().__init__(" ".join(str(m) for m in self.errors.values()))


class NotAllowed(RuleError):
    """The rule depends on who asks, and this person may not."""


class Conflict(RuleError):
    """Someone else changed the record in the meantime."""
