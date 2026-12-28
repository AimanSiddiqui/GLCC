class RequestDetails:
    """Adds who and what to errors of a request. Ids only: a log is no place for names."""

    def filter(self, record):
        request = getattr(record, "request", None)
        # Only a user that is loaded already. The database may be the very thing that failed.
        user = getattr(request, "_cached_user", None)
        record.who = f" [{request.method} user={user.pk if user else '-'}]" if hasattr(
            request, "method") else ""
        return True
