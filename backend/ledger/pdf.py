"""Prints the reports as A4 PDFs."""

import re
from contextlib import contextmanager
from pathlib import Path

from fpdf import FPDF

FONTS = Path(__file__).parent / "fonts"
LINE, PAD = 5, 1.2  # millimetres
ARABIC = re.compile("[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]")
INK, SOFT, RULE = (23, 27, 33), (91, 100, 112), (210, 215, 222)


def money(value):
    return f"{value:,.2f}" if value else ""


def balance(value):
    if not value:
        return "0.00"
    return f"{abs(value):,.2f} {'Dr' if value > 0 else 'Cr'}"


def day(value):
    return f"{value.day} {value:%b %Y}"


class Report(FPDF):
    def __init__(self, member, title, subtitle, printed):
        super().__init__(format="A4")
        self.org, self.heading, self.subtitle = member.organization, title, subtitle
        self.printed = f"Printed by {member.user.name}, {day(printed)}"
        self.add_font("DejaVu", "", FONTS / "DejaVuSansCondensed.ttf")
        self.add_font("DejaVu", "B", FONTS / "DejaVuSansCondensed-Bold.ttf")
        self.add_font("Noto", "", FONTS / "NotoNaskhArabic.ttf")
        self.add_font("Noto", "B", FONTS / "NotoNaskhArabic-Bold.ttf")
        self.set_fallback_fonts(["DejaVu"], exact_match=False)
        self.set_title(title)
        self.set_margins(14, 14)
        self.set_auto_page_break(True, 18)
        self.set_font("DejaVu", size=9)
        self.set_draw_color(*RULE)

    def header(self):
        self.set_text_color(*INK)
        self.set_font(style="B", size=15)
        self.write_cell(0, self.heading, h=8, new_x="LMARGIN", new_y="NEXT")
        self.set_font(style="", size=9)
        self.set_text_color(*SOFT)
        self.write_cell(0, self.org.name, h=5, new_x="LMARGIN", new_y="NEXT")
        self.write_cell(0, f"{self.subtitle}. Amounts in {self.org.base_currency}.",
                        h=5, new_x="LMARGIN", new_y="NEXT")
        self.ln(4)
        self.set_text_color(*INK)

    def footer(self):
        self.set_y(-13)
        self.set_font(style="", size=8)
        self.set_text_color(*SOFT)
        self.write_cell(self.epw / 2, self.printed, h=5)
        self.cell(self.epw / 2, 5, f"Page {self.page_no()} of {{nb}}", align="R")
        self.set_text_color(*INK)

    @contextmanager
    def script(self, text):
        """Picks the font for the text. DejaVu lacks some Urdu letters, such as the final ye."""
        arabic = bool(ARABIC.search(text))
        special = arabic or any(ord(c) > 0x058F and not 0x2000 <= ord(c) < 0x2100 for c in text)
        if arabic:
            self.set_font("Noto")
        # Joins letters and sets direction. Slow, so only if needed.
        if special:
            self.set_text_shaping(True)
        yield
        if special:
            self.set_text_shaping(False)
        if arabic:
            self.set_font("DejaVu")

    def write_cell(self, width, text="", **options):
        with self.script(text):
            self.cell(width, text=text, **options)

    def wrap(self, text, width):
        with self.script(text):
            if self.get_string_width(text) <= width - 2 * self.c_margin:
                return [text]
            return self.multi_cell(width, LINE, text, dry_run=True, output="LINES")

    def draw_row(self, widths, align, cells, bold=False):
        self.set_font(style="B" if bold else "")
        wrapped = [self.wrap(str(c), w) for c, w in zip(cells, widths)]
        height = max(map(len, wrapped)) * LINE + 2 * PAD
        top = self.get_y()
        if top + height > self.page_break_trigger:
            return False
        x = self.l_margin
        for lines, width, side in zip(wrapped, widths, align):
            for i, line in enumerate(lines):
                self.set_xy(x, top + PAD + i * LINE)
                self.write_cell(width, line, h=LINE, align=side)
            x += width
        self.line(self.l_margin, top + height, self.l_margin + self.epw, top + height)
        self.set_y(top + height)
        return True

    def grid(self, parts, align, headings, rows, bold=()):
        """`bold` holds the positions of the rows that stand out, such as the totals.

        Draws the rows itself: the library's own table takes 20 seconds for 5,000 rows.
        """
        widths = [self.epw * part / sum(parts) for part in parts]

        def new_page():
            self.add_page()
            self.set_text_color(*SOFT)
            self.draw_row(widths, align, headings, True)
            self.set_text_color(*INK)

        new_page()
        for i, row in enumerate(rows):
            if not self.draw_row(widths, align, row, i in bold):
                new_page()
                self.draw_row(widths, align, row, i in bold)
        return bytes(self.output())


R, L = "R", "L"


def trial_balance_pdf(member, data, printed):
    rows = [(r["code"], r["name"], r["type"].title(), money(r["debit"]), money(r["credit"]))
            for r in data["rows"]]
    rows.append(("", "Total", "", balance(0) if not rows else money(data["debit"]),
                 balance(0) if not rows else money(data["credit"])))
    report = Report(member, "Trial balance", f"As of {day(data['as_of'])}", printed)
    return report.grid((14, 40, 16, 24, 24), (L, L, L, R, R),
                       ("Code", "Account", "Type", "Debit", "Credit"), rows, {len(rows) - 1})


def general_ledger_pdf(member, data, printed):
    rows = [(day(data["start"]), "", "Opening balance", "", "", balance(data["opening"]))]
    rows += [(day(r["date"]), r["number"], r["description"], money(r["debit"]),
              money(r["credit"]), balance(r["balance"])) for r in data["rows"]]
    rows.append((day(data["end"]), "", "Closing balance", money(data["debit"]),
                 money(data["credit"]), balance(data["closing"])))
    subtitle = f"{data['code']} {data['name']}, {day(data['start'])} to {day(data['end'])}"
    report = Report(member, "General ledger", subtitle, printed)
    return report.grid((19, 17, 42, 23, 23, 27), (L, L, L, R, R, R),
                       ("Date", "Voucher", "Description", "Debit", "Credit", "Balance"),
                       rows, {0, len(rows) - 1})


TITLES = {"asset": "Assets", "liability": "Liabilities", "equity": "Equity",
          "income": "Income", "expense": "Expenses"}


def statement(member, title, subtitle, data, last, printed):
    """Sections with their totals. `last` is the line that sums the whole statement up."""
    rows, bold = [], set()

    def strong(*row):
        bold.add(len(rows))
        rows.append(row)

    for part in data["sections"]:
        name = TITLES[part["type"]]
        strong("", name, "")
        for r in part["rows"]:
            indent = "\u00a0" * 5 * r["depth"]
            rows.append((r["code"], indent + r["name"], f"{r['amount']:,.2f}"))
        strong("", f"Total {name.lower()}", f"{part['total']:,.2f}")
    strong("", last[0], f"{last[1]:,.2f}")
    report = Report(member, title, subtitle, printed)
    return report.grid((16, 70, 28), (L, L, R), ("Code", "Account", "Amount"), rows, bold)


def income_statement_pdf(member, data, printed):
    return statement(member, "Income statement", f"{day(data['start'])} to {day(data['end'])}",
                     data, ("Net loss" if data["profit"] < 0 else "Net profit", data["profit"]),
                     printed)


def balance_sheet_pdf(member, data, printed):
    return statement(member, "Balance sheet", f"As of {day(data['as_of'])}",
                     data, ("Total liabilities and equity", data["funding"]), printed)


def chart_pdf(member, tree, printed):
    rows = [("\u00a0" * 5 * depth + a.code, a.name, a.get_type_display(),
             "Entries" if a.is_postable else "Group", "Active" if a.is_active else "Off")
            for a, depth in tree]
    groups = {i for i, (a, _) in enumerate(tree) if not a.is_postable}
    report = Report(member, "Chart of accounts", f"{len(tree)} accounts", printed)
    return report.grid((30, 56, 20, 18, 14), L * 5, ("Code", "Account", "Type", "Used for", "Status"),
                       rows, groups)
