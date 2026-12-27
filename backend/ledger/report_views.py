from decimal import Decimal

from django.http import HttpResponse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from access.serializers import OrgField

from . import pdf, reports
from .models import Account

PDF_LIMIT = 5000


def exact(value):
    """Amounts travel as text. As JSON numbers they would turn into inexact floats."""
    if isinstance(value, Decimal):
        return f"{value:.2f}"
    if isinstance(value, dict):
        return {k: exact(v) for k, v in value.items()}
    if isinstance(value, list):
        return [exact(v) for v in value]
    return value


class TrialBalanceQuery(serializers.Serializer):
    as_of = serializers.DateField()


class DatesQuery(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()

    def validate(self, data):
        if data["end"] < data["start"]:
            raise ValidationError({"end": "The end can't be before the start."})
        return data


class LedgerQuery(DatesQuery):
    account = OrgField(queryset=Account.objects.all())
    page = serializers.IntegerField(min_value=1, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=200, default=8)


class ReportView(APIView):
    """Answers with the figures, or with the same figures as a PDF under pdf/."""

    module = "reports"
    pdf = False
    query = None

    def get(self, request):
        given = {}
        if self.query:
            form = self.query(data=request.query_params, context={"request": request})
            form.is_valid(raise_exception=True)
            given = form.validated_data
        member = request.membership
        if not self.pdf:
            return Response(exact(self.figures(member.organization, given)))
        name, content = self.print(member, given, timezone.localtime())
        response = HttpResponse(content, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{name}.pdf"'
        response["Cache-Control"] = "no-store"
        return response


class TrialBalanceView(ReportView):
    query = TrialBalanceQuery

    def figures(self, org, given):
        return reports.trial_balance(org, given["as_of"])

    def print(self, member, given, now):
        data = self.figures(member.organization, given)
        return f"trial-balance-{given['as_of']}", pdf.trial_balance_pdf(member, data, now)


class OverviewView(ReportView):
    query = TrialBalanceQuery

    def figures(self, org, given):
        return reports.overview(org, given["as_of"])


class IncomeStatementView(ReportView):
    query = DatesQuery

    def figures(self, org, given):
        return reports.income_statement(org, given["start"], given["end"])

    def print(self, member, given, now):
        data = self.figures(member.organization, given)
        name = f"income-statement-{given['start']}-to-{given['end']}"
        return name, pdf.income_statement_pdf(member, data, now)


class BalanceSheetView(ReportView):
    query = TrialBalanceQuery

    def figures(self, org, given):
        return reports.balance_sheet(org, given["as_of"])

    def print(self, member, given, now):
        data = self.figures(member.organization, given)
        return f"balance-sheet-{given['as_of']}", pdf.balance_sheet_pdf(member, data, now)


class GeneralLedgerView(ReportView):
    query = LedgerQuery

    def figures(self, org, given):
        size = given["page_size"]
        return reports.general_ledger(
            given["account"], given["start"], given["end"], (given["page"] - 1) * size, size
        )

    def print(self, member, given, now):
        data = reports.general_ledger(
            given["account"], given["start"], given["end"], limit=PDF_LIMIT
        )
        # Never hand out a report that silently leaves entries out.
        if data["count"] > PDF_LIMIT:
            raise ValidationError({"detail": (
                f"This is {data['count']:,} entries. Choose shorter dates, up to "
                f"{PDF_LIMIT:,} entries fit in one PDF."
            )})
        name = f"general-ledger-{given['account'].pk}-{given['start']}-to-{given['end']}"
        return name, pdf.general_ledger_pdf(member, data, now)


class ChartView(ReportView):
    def figures(self, org, given):
        return [
            {"id": a.pk, "code": a.code, "name": a.name, "type": a.type, "parent": a.parent_id,
             "is_postable": a.is_postable, "is_active": a.is_active, "depth": depth}
            for a, depth in reports.chart_of_accounts(org)
        ]

    def print(self, member, given, now):
        tree = reports.chart_of_accounts(member.organization)
        return "chart-of-accounts", pdf.chart_pdf(member, tree, now)
