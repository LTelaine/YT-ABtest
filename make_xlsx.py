# -*- coding: utf-8 -*-
"""Bundle the web_* CSVs into one xlsx for import into Google Sheets.

Usage: python -I make_xlsx.py <csvdir> <out.xlsx>
Prints ASCII only.
"""
import csv, sys, os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment

CSVDIR, OUT = sys.argv[1], sys.argv[2]
ORDER = ["web_videos", "web_rules", "web_rule_cases", "web_shows",
         "web_axes", "web_predictions"]
NUMERIC = set("""days_live views impressions ctr avg_view_pct subs_delta subs_per_1k
nonsub_views likes comments shares engagement_rate engagement_vs_median female_pct
male_pct ta_shift a_share b_share diff support_n support_ref_n support_thumbonly_n
support_confounded_n counter_n support_n_calc counter_n_calc mean_gap_support
mean_gap_n n_videos female_median engagement_median ctr_median subs_per_1k_median
tests referenceable decided tie tie_rate confidence_pct actual_diff""".split())

HEAD_FONT = Font(name="Consolas", size=10, bold=True, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor="2F5597")

wb = Workbook()
wb.remove(wb.active)
total = 0
for name in ORDER:
    p = os.path.join(CSVDIR, name + ".csv")
    if not os.path.exists(p):
        continue
    ws = wb.create_sheet(name)
    with open(p, encoding="utf-8-sig", newline="") as f:
        for i, row in enumerate(csv.reader(f)):
            out = []
            if i == 0:
                hdr = row
                out = row
            else:
                for k, v in zip(hdr, row):
                    if v == "":
                        out.append(None)
                    elif k in NUMERIC:
                        try:
                            out.append(float(v) if ("." in v or "e" in v.lower()) else int(v))
                        except ValueError:
                            out.append(v)
                    else:
                        out.append(v)
            ws.append(out)
            total += 1
    for c in ws[1]:
        c.font = HEAD_FONT
        c.fill = HEAD_FILL
        c.alignment = Alignment(vertical="center")
    ws.freeze_panes = "A2"
    for j, k in enumerate(hdr, start=1):
        ws.column_dimensions[ws.cell(row=1, column=j).column_letter].width = min(
            34, max(10, len(k) + 4))
    print("%-18s rows=%d cols=%d" % (name, ws.max_row - 1, ws.max_column))

wb.save(OUT)
print("saved %s (%d cells written)" % (OUT, total))
