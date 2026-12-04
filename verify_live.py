# -*- coding: utf-8 -*-
"""比對「網頁從試算表即時讀到的資料」和「本機快照」，找出被吃掉的欄位。

用法：
    python verify_live.py                      # 用預設試算表 ID
    python verify_live.py <試算表ID>

做完 sheet-setup.md 的步驟後跑一次。它會告訴你：
  - 6 個 web_* 分頁是不是都建好了、讀得到
  - 每個分頁讀到幾列，跟快照差多少
  - 哪些欄位「快照有值、試算表讀到卻是空的」——那就是 Google 的型別推斷吃掉了資料

主控台只印 ASCII；中文報告寫到 verify_live_report.txt。
"""
import csv, io, json, os, sys, urllib.parse, urllib.request

SHEET = sys.argv[1] if len(sys.argv) > 1 else "1nvV2Q4V9cSLC_xyPC1tUUgj-h4tBPs_REN6lObyxqpY"
HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "data", "snapshot.json")
REPORT = os.path.join(HERE, "verify_live_report.txt")

# 分頁不存在時 gviz 不會報錯，會默默回傳第一個分頁，
# 所以每個分頁都要驗一個只有它才有的欄名。
TABS = [("web_videos", "videos", "video_id"), ("web_rules", "rules", "rule_id"),
        ("web_shows", "shows", "group"), ("web_axes", "axes", "axis"),
        ("web_meta", None, "key"), ("web_predictions", None, "logged_at")]

NUMERIC = set("""days_live views impressions ctr avg_view_pct subs_delta subs_per_1k
nonsub_views likes comments shares engagement_rate engagement_vs_median female_pct
male_pct ta_shift a_share b_share diff support_n support_ref_n support_thumbonly_n
support_confounded_n counter_n n_videos female_median engagement_median ctr_median
subs_per_1k_median tests referenceable decided tie tie_rate""".split())

out = []


def say(line_ascii, line_cjk=None):
    print(line_ascii)
    out.append(line_cjk if line_cjk is not None else line_ascii)


def fetch_tab(tab):
    # headers=1 不能省：不指定的話 gviz 會依整欄多數型別把第一列的英文欄名清空
    url = ("https://docs.google.com/spreadsheets/d/%s/gviz/tq?tqx=out:csv&headers=1&sheet=%s"
           % (urllib.parse.quote(SHEET), urllib.parse.quote(tab)))
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    body = urllib.request.urlopen(req, timeout=60).read().decode("utf-8-sig")
    if body.lstrip().startswith("<"):
        raise RuntimeError("找不到分頁，或試算表沒有開放檢視")
    rows = list(csv.reader(io.StringIO(body)))
    if not rows:
        return [], []
    hdr = [h.strip() for h in rows[0]]
    recs = []
    for r in rows[1:]:
        d = dict(zip(hdr, [c.strip() for c in r]))
        if any(v for v in d.values()):
            recs.append(d)
    return hdr, recs


def norm(v, key):
    """把兩邊化成可以比較的字串：數字欄去掉逗號與百分號並四捨五入。"""
    if v is None or v == "":
        return ""
    s = str(v).strip()
    if key in NUMERIC:
        s = s.replace(",", "")
        pctg = s.endswith("%")
        if pctg:
            s = s[:-1]
        try:
            x = float(s)
        except ValueError:
            return s
        if pctg:
            x /= 100.0
        return "%.4f" % x
    return s


snap = json.load(open(SNAP, encoding="utf-8")) if os.path.exists(SNAP) else None
say("sheet: " + SHEET, "試算表 ID：" + SHEET)
say("", "")

problems = 0
for tab, snapkey, sig in TABS:
    try:
        hdr, recs = fetch_tab(tab)
    except Exception as e:
        problems += 1
        say("MISSING  %-18s %s" % (tab, type(e).__name__),
            "✗ %-18s 讀不到：%s" % (tab, e))
        continue
    if sig not in hdr:
        problems += 1
        say("NOTAB    %-18s signature column '%s' absent" % (tab, sig),
            "✗ %-18s 這個分頁不存在。\n"
            "    （gviz 在分頁名稱找不到時不會報錯，會默默回傳第一個分頁，所以上面讀到的是「說明」頁的內容。）\n"
            "    請照 sheet-setup.md 新增這個分頁，第一列要有 `%s` 這個欄名。" % (tab, sig))
        continue
    say("OK       %-18s rows=%-4d cols=%d" % (tab, len(recs), len(hdr)),
        "✓ %-18s %d 列 × %d 欄" % (tab, len(recs), len(hdr)))

    if snapkey is None or not snap:
        continue
    ref = snap.get(snapkey, [])
    if len(recs) != len(ref):
        problems += 1
        say("  ROWDIFF live=%d snapshot=%d" % (len(recs), len(ref)),
            "  ⚠ 列數不同：試算表 %d 列，快照 %d 列（新增過資料就會不同，屬正常）"
            % (len(recs), len(ref)))

    missing_cols = [k for k in (ref[0].keys() if ref else []) if k not in hdr
                    and k not in ("has_ab", "has_result", "support_n_calc",
                                  "counter_n_calc", "mean_gap_support", "mean_gap_n")]
    if missing_cols:
        problems += 1
        say("  NOCOL   " + ",".join(missing_cols[:6]),
            "  ✗ 試算表少了這些欄名：" + "、".join(missing_cols))

    # 逐格比對（只比兩邊都有的列數與欄位）
    n = min(len(recs), len(ref))
    dropped, differ = {}, {}
    for i in range(n):
        for k in hdr:
            if k not in ref[i]:
                continue
            a, b = norm(recs[i].get(k), k), norm(ref[i].get(k), k)
            if a == b:
                continue
            if a == "" and b != "":
                dropped[k] = dropped.get(k, 0) + 1
            else:
                differ[k] = differ.get(k, 0) + 1
    if dropped:
        problems += 1
        say("  DROPPED " + ", ".join("%s:%d" % kv for kv in sorted(dropped.items())),
            "  ✗ 快照有值、試算表讀到卻是空的（疑似型別推斷吃掉）："
            + "、".join("%s %d 格" % kv for kv in sorted(dropped.items())))
    if differ:
        say("  DIFFER  " + ", ".join("%s:%d" % kv for kv in sorted(differ.items())),
            "  · 兩邊值不同（資料更新過就會不同）："
            + "、".join("%s %d 格" % kv for kv in sorted(differ.items())))

say("", "")
if problems:
    say("%d issue(s) -> see report" % problems,
        "共 %d 項要處理，細節見上。" % problems)
else:
    say("all tabs readable and consistent",
        "6 個分頁都讀得到，而且跟快照一致。網頁可以直接連線使用。")

open(REPORT, "w", encoding="utf-8").write("\n".join(out))
print("report -> " + REPORT)
sys.exit(1 if problems else 0)
