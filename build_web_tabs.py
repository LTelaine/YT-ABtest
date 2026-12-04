# -*- coding: utf-8 -*-
"""Flatten the AB tracker workbook into machine-readable web_* tabs.

Usage: python -I build_web_tabs.py <src.xlsx> <outdir>
Prints ASCII only.
"""
import json, sys, csv, datetime, os
from collections import defaultdict, OrderedDict
import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(OUT, "csv"), exist_ok=True)

# Chinese header (row 4 of the master tab) -> stable english key
COLMAP = OrderedDict([
    ("影片 ID", "video_id"), ("節目分組", "group"),
    ("節目", "show"), ("集數", "ep"),
    ("影片標題", "title_a"), ("上架日期", "publish_date"),
    ("上架天數", "days_live"), ("天數分組", "days_bucket"),
    ("觀看次數", "views"), ("曝光次數", "impressions"),
    ("CTR", "ctr"), ("平均觀看時長", "avg_view_duration"),
    ("影片長度", "video_length"), ("平均觀看百分比", "avg_view_pct"),
    ("訂閱增減", "subs_delta"), ("每千次觀看訂閱數", "subs_per_1k"),
    ("非訂閱者觀看次數", "nonsub_views"), ("喜歡", "likes"),
    ("留言", "comments"), ("分享", "shares"),
    ("觀看互動率", "engagement_rate"),
    ("互動率 vs 節目中位數", "engagement_vs_median"),
    ("主要年齡層", "top_age"), ("女性比例", "female_pct"),
    ("男性比例", "male_pct"),
    ("TA 偏移（女性比例 vs 節目中位數）", "ta_shift"),
    ("縮圖文案 A", "thumb_a"), ("A 觀看時間占比", "a_share"),
    ("影片標題 B", "title_b"), ("縮圖文案 B", "thumb_b"),
    ("B 觀看時間占比", "b_share"), ("差距（A−B）", "diff"),
    ("判定", "verdict"), ("參考等級", "ref_level"),
    ("測試範圍", "test_scope"), ("標題與縮圖同方向", "same_direction"),
    ("變因檢查", "confound_check"), ("變因說明", "confound_note"),
    ("主軸", "axis"), ("子變數", "subvar"),
    ("A 取值", "a_value"), ("B 取值", "b_value"),
    ("對應特性", "traits"), ("事前假設", "hypothesis"),
    ("預測勝出", "predicted"), ("是否符合預測", "predict_hit"),
    ("下一步決策", "next_decision"), ("紀錄類型", "record_type"),
    ("填寫來源", "source"),
])


def norm(v):
    if v is None:
        return ""
    if isinstance(v, datetime.datetime):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, datetime.date):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, datetime.time):
        return "%d:%02d:%02d" % (v.hour, v.minute, v.second)
    if isinstance(v, datetime.timedelta):
        t = int(v.total_seconds())
        return "%d:%02d:%02d" % (t // 3600, (t % 3600) // 60, t % 60)
    return v


wb = openpyxl.load_workbook(SRC, data_only=True)
ws = wb["總表"]
rows = list(ws.iter_rows(values_only=True))
hdr = [("" if c is None else str(c).strip()) for c in rows[3]]
keys, unknown = [], []
for h in hdr:
    if h in COLMAP:
        keys.append(COLMAP[h])
    else:
        keys.append(None)
        if h:
            unknown.append(h)
if unknown:
    print("WARN unmapped headers: %d" % len(unknown))
    open(os.path.join(OUT, "unmapped.txt"), "w", encoding="utf-8").write("\n".join(unknown))

videos = []
for r in rows[4:]:
    rec = {}
    for k, v in zip(keys, r):
        if k:
            rec[k] = norm(v)
    if not rec.get("video_id"):
        continue
    # an A/B was run if a B variant exists at all; a result exists only once the shares are in
    rec["has_ab"] = bool(str(rec.get("title_b", "")).strip() or str(rec.get("thumb_b", "")).strip())
    rec["has_result"] = bool(str(rec.get("a_share", "")).strip() and str(rec.get("b_share", "")).strip())
    videos.append(rec)

# ---- rule cases: long table exploded from the traits column ----
cases = []
for v in videos:
    raw = str(v.get("traits", "")).strip()
    if not raw:
        continue
    for tok in raw.replace("；", ";").split(";"):
        tok = tok.strip()
        if len(tok) < 4:
            continue
        rid, sign = tok[:3], tok[3:4]
        if sign not in ("+", "-"):
            continue
        cases.append({
            "rule_id": rid, "polarity": "support" if sign == "+" else "counter",
            "video_id": v["video_id"], "group": v.get("group", ""), "ep": v.get("ep", ""),
            "title_a": v.get("title_a", ""), "thumb_a": v.get("thumb_a", ""),
            "title_b": v.get("title_b", ""), "thumb_b": v.get("thumb_b", ""),
            "a_share": v.get("a_share", ""), "b_share": v.get("b_share", ""),
            "diff": v.get("diff", ""), "verdict": v.get("verdict", ""),
            "ref_level": v.get("ref_level", ""), "test_scope": v.get("test_scope", ""),
            "confound_check": v.get("confound_check", ""), "axis": v.get("axis", ""),
            "subvar": v.get("subvar", ""), "a_value": v.get("a_value", ""),
            "b_value": v.get("b_value", ""), "hypothesis": v.get("hypothesis", ""),
        })

# ---- rules ----
wr = wb["TA 特性清單"]
rr = list(wr.iter_rows(values_only=True))
RK = ["rule_id", "scope", "statement", "support_eps", "counter_eps", "support_n",
      "support_ref_n", "support_thumbonly_n", "support_confounded_n", "counter_n",
      "confidence_label", "next_test", "updated", "source"]
rules = []
for r in rr[3:]:
    rec = {k: norm(v) for k, v in zip(RK, r)}
    if not rec.get("rule_id"):
        continue
    rules.append(rec)

# cross-check the exploded cases against the rule sheet's own counts
cnt = defaultdict(lambda: {"support": 0, "counter": 0})
for c in cases:
    cnt[c["rule_id"]][c["polarity"]] += 1
mism = []
for rule in rules:
    rid = rule["rule_id"]
    s_sheet = rule.get("support_n") or 0
    c_sheet = rule.get("counter_n") or 0
    s_calc, c_calc = cnt[rid]["support"], cnt[rid]["counter"]
    rule["support_n_calc"], rule["counter_n_calc"] = s_calc, c_calc
    if int(s_sheet or 0) != s_calc or int(c_sheet or 0) != c_calc:
        mism.append("%s sheet=%s/%s calc=%d/%d" % (rid, s_sheet, c_sheet, s_calc, c_calc))

# mean gap per rule, excluding confounded tests (the sheet's own rule)
CONF = "變因太多"
for rule in rules:
    rid = rule["rule_id"]
    gaps = []
    for c in cases:
        if c["rule_id"] != rid or c["polarity"] != "support":
            continue
        if CONF in str(c["confound_check"]):
            continue
        try:
            gaps.append(abs(float(c["diff"])))
        except (TypeError, ValueError):
            pass
    rule["mean_gap_support"] = round(sum(gaps) / len(gaps), 4) if gaps else ""
    rule["mean_gap_n"] = len(gaps)

# ---- shows / axes ----
wsx = wb["節目基準"]
SK = ["group", "n_videos", "female_median", "top_age", "engagement_median",
      "ctr_median", "subs_per_1k_median"]
shows = [{k: norm(v) for k, v in zip(SK, r)}
         for r in list(wsx.iter_rows(values_only=True))[3:] if r[0]]

wax = wb["主軸統計"]
ax = list(wax.iter_rows(values_only=True))
AK = ["axis", "subvar", "tests", "referenceable", "decided", "tie", "tie_rate"]
# 這張表有兩塊：第 4–17 列是「主軸 × 子變數」，第 18 列空白，
# 第 19 列之後是另一塊「主軸 × 節目」。
# 舊版用 `if r[0] and r[1]` 過濾，結果 (a) 第二塊的表頭和資料列漏了進來，
# 最右欄算出 200%／100%；(b) 第 21 列因為「理財=0」是 falsy 被誤判成空列丟掉。
# 改成遇到第一個完全空白的列就停，兩塊各自處理。
axes, axes_by_show = [], []
for r in ax[3:]:
    if not any(c not in (None, "") for c in r):
        break
    axes.append({k: norm(v) for k, v in zip(AK, r)})

# 第二塊：找到「主軸 × 節目」那一列之後，下一列是表頭，再下面是資料
for i, r in enumerate(ax):
    if r and r[0] and "主軸 × 節目" in str(r[0]):
        hdr2 = [str(c).strip() for c in ax[i + 1] if c not in (None, "")]
        for r2 in ax[i + 2:]:
            if not r2 or r2[0] in (None, ""):
                break
            rec = {"axis": norm(r2[0])}
            for g, v in zip(hdr2[1:], r2[1:]):
                rec[g] = norm(v)
            axes_by_show.append(rec)
        break

# ---- meta ----
wm = wb["說明"]
meta = {"as_of": "", "min_views_reject": None, "min_views_ref": None,
        "win_threshold": None, "ab_sum_min": None,
        "source_sheet": "1nvV2Q4V9cSLC_xyPC1tUUgj-h4tBPs_REN6lObyxqpY",
        "generated": datetime.datetime.now().strftime("%Y-%m-%d %H:%M")}
MM = {"資料截至": "as_of", "不採用：觀看數低於": "min_views_reject",
      "可參考：觀看數至少": "min_views_ref", "勝出門檻：差距至少": "win_threshold",
      "資料待確認：A+B 低於": "ab_sum_min"}
for r in wm.iter_rows(values_only=True):
    if len(r) > 2 and r[1] in MM:
        meta[MM[r[1]]] = norm(r[2])

# ---- predictions ledger (empty, append-only) ----
PRED_HDR = ["logged_at", "group", "ep", "video_id", "title_a", "thumb_a", "title_b",
            "thumb_b", "rules_hit", "predicted_winner", "confidence_pct", "rationale",
            "actual_verdict", "actual_diff", "hit", "logged_by"]


def write_csv(name, header, rows_):
    p = os.path.join(OUT, "csv", name + ".csv")
    with open(p, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        for d in rows_:
            w.writerow([d.get(k, "") for k in header])
    return p


VK = list(COLMAP.values()) + ["has_ab", "has_result"]
CK = ["rule_id", "polarity", "video_id", "group", "ep", "title_a", "thumb_a", "title_b",
      "thumb_b", "a_share", "b_share", "diff", "verdict", "ref_level", "test_scope",
      "confound_check", "axis", "subvar", "a_value", "b_value", "hypothesis"]
RK2 = RK + ["support_n_calc", "counter_n_calc", "mean_gap_support", "mean_gap_n"]
write_csv("web_videos", VK, videos)
write_csv("web_rules", RK2, rules)
write_csv("web_rule_cases", CK, cases)
write_csv("web_shows", SK, shows)
write_csv("web_axes", AK, axes)
write_csv("web_predictions", PRED_HDR, [])

# ---- 分母說明：每個數字各自代表什麼範圍，算出來不要寫死 ----
def _dates(rows):
    ds = sorted(d["publish_date"] for d in rows if d.get("publish_date"))
    return [ds[0], ds[-1]] if ds else ["", ""]


ab_rows = [v for v in videos if v["has_ab"]]
res_rows = [v for v in videos if v["has_result"]]
labelled = [v for v in videos if str(v.get("axis", "")).strip()]
traited = [v for v in videos if str(v.get("traits", "")).strip()]
meta["scope"] = {
    "videos_total": len(videos),
    "ab_total": len(ab_rows), "ab_range": _dates(ab_rows),
    "ab_with_result": len(res_rows),
    "ab_pending_result": len(ab_rows) - len(res_rows),
    "labelled": len(labelled), "labelled_range": _dates(labelled),
    "traited": len(traited),
    "unlabelled": len(ab_rows) - len(labelled),
    "rules_updated": sorted({str(r.get("updated", "")) for r in rules if r.get("updated")})[-1:] or [""],
    "ctr_report_range": ["2026-09-18", "2026-11-22"],
}

snap = {"meta": meta, "videos": videos, "rules": rules, "rule_cases": cases,
        "axes_by_show": axes_by_show,
        "shows": shows, "axes": axes,
        "schema": {"videos": VK, "rules": RK2, "rule_cases": CK, "predictions": PRED_HDR}}
json.dump(snap, open(os.path.join(OUT, "snapshot.json"), "w", encoding="utf-8"),
          ensure_ascii=False, separators=(",", ":"))

ab = [v for v in videos if v["has_ab"]]
res = [v for v in videos if v["has_result"]]
print("videos=%d  with_ab=%d  with_result=%d  rules=%d  rule_cases=%d  shows=%d  axes=%d"
      % (len(videos), len(ab), len(res), len(rules), len(cases), len(shows), len(axes)))
print("rule count mismatches vs TA sheet: %d" % len(mism))
for m in mism:
    print("  " + m)
print("snapshot bytes=%d" % os.path.getsize(os.path.join(OUT, "snapshot.json")))
