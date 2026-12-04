# -*- coding: utf-8 -*-
"""Emit sheet-setup.md: the exact header rows and live-reference formulas
to paste into the Google spreadsheet, plus a mixed-type warning scan.

Usage: python -I make_setup.py <csvdir> <out.md>
Prints ASCII only.
"""
import csv, sys, os, json

CSVDIR, OUT = sys.argv[1], sys.argv[2]

SPEC = [
    ("web_videos", "總表", "A5:AW500",
     "每支長影片一列。總表第 4 列是中文欄名，資料從第 5 列開始。"),
    ("web_rules", "'TA 特性清單'", "A4:N200",
     "10 條原則。支持數／反例數本來就是 COUNTIF 公式，會跟著總表自動更新。"),
    ("web_shows", "節目基準", "A4:G100",
     "7 個節目的 TA 中位數。"),
    ("web_axes", "主軸統計", "A4:G17",
     "只取第一塊（主軸 × 子變數）。第 19 列以下那塊「主軸 × 節目」不要拉進來。"),
]

# B 欄一律用 TO_TEXT 包起來，整欄統一成文字。
# 混型別時 gviz 會把少數派清成空字串，as_of 那一格就是會被清掉的那一個。
# 網頁端的 toNum() 本來就讀得懂 "2,000" 和 "7%"，所以不會因此算錯。
META = [
    ("as_of", "=TEXT('說明'!C4,\"yyyy-mm-dd\")"),
    ("min_views_reject", "=TO_TEXT('說明'!C5)"),
    ("min_views_ref", "=TO_TEXT('說明'!C6)"),
    ("win_threshold", "=TO_TEXT('說明'!C7)"),
    ("ab_sum_min", "=TO_TEXT('說明'!C8)"),
]


def hdr(name):
    p = os.path.join(CSVDIR, name + ".csv")
    with open(p, encoding="utf-8-sig", newline="") as f:
        return next(csv.reader(f))


def rows(name):
    p = os.path.join(CSVDIR, name + ".csv")
    with open(p, encoding="utf-8-sig", newline="") as f:
        r = csv.reader(f)
        h = next(r)
        return h, list(r)


# ---- mixed-type scan on web_videos: columns where gviz might drop values ----
h, rs = rows("web_videos")
warn = []
for j, k in enumerate(h):
    nums = texts = 0
    for row in rs:
        v = row[j] if j < len(row) else ""
        if v == "":
            continue
        try:
            float(v.replace(",", ""))
            nums += 1
        except ValueError:
            texts += 1
    if nums and texts:
        minority = "文字" if texts < nums else "數字"
        warn.append((k, nums, texts, minority))

L = []
L.append("# Google 試算表：要加的 6 個分頁")
L.append("")
L.append("目標是**網頁直接讀試算表**，不是在雲端放一份會過期的複本。")
L.append("所以這 6 個分頁只放一條參照公式，你照舊只改原本的「總表」，網頁下次載入就看得到。")
L.append("")
L.append("> 試算表 ID：`1nvV2Q4V9cSLC_xyPC1tUUgj-h4tBPs_REN6lObyxqpY`")
L.append("> 這組公式已經驗過：Google 版的公式全部保留，而且 `總表!$AQ$5:$AQ$500` 這類範圍已經拉到第 500 列，新增的列會自動算進去。")
L.append("")
L.append("## 為什麼第一列要用英文欄名")
L.append("")
L.append("這份表一週內就從 11/25 版變成 12/03 v2，說明頁 r023 還寫著「有 3 筆的 A、B 跟 11/25 版相反」。")
L.append("網頁如果按欄位位置讀，你下次在總表插一欄，整頁就壞了。")
L.append("認英文 key 之後，中文欄名怎麼改、欄位怎麼搬都不影響——**只有新增或刪除欄位才需要回來改這一列**。")
L.append("")

for name, src, rng, note in SPEC:
    keys = hdr(name)
    # web_videos / web_rules 的 CSV 末尾有程式算出來的欄，試算表端不需要
    if name == "web_videos":
        keys = [k for k in keys if k not in ("has_ab", "has_result")]
    if name == "web_rules":
        keys = [k for k in keys if k not in ("support_n_calc", "counter_n_calc",
                                             "mean_gap_support", "mean_gap_n")]
    L.append("---")
    L.append("")
    L.append("## %s" % name)
    L.append("")
    L.append(note)
    L.append("")
    L.append("**1. 新增一個分頁，命名為 `%s`（名稱要一模一樣，網頁是按名字找的）**" % name)
    L.append("")
    L.append("**2. 貼到 A1**（複製下面整行，Google 試算表會自動依 Tab 分欄）")
    L.append("")
    L.append("```")
    L.append("\t".join(keys))
    L.append("```")
    L.append("")
    L.append("**3. 貼到 A2**")
    L.append("")
    L.append("```")
    L.append("=ARRAYFORMULA(IF(%s!%s=\"\",\"\",%s!%s))" % (src, rng, src, rng))
    L.append("```")
    L.append("")
    L.append("共 %d 欄。" % len(keys))
    L.append("")

L.append("---")
L.append("")
L.append("## web_meta")
L.append("")
L.append("說明頁那幾個門檻參數。兩欄就好。")
L.append("")
L.append("| 儲存格 | 內容 |")
L.append("|---|---|")
L.append("| A1 | `key` |")
L.append("| B1 | `value` |")
for i, (k, f) in enumerate(META, start=2):
    L.append("| A%d | `%s` |" % (i, k))
    L.append("| B%d | `%s` |" % (i, f))
L.append("")
L.append("---")
L.append("")
L.append("## web_predictions")
L.append("")
L.append("**事前登記用，只進不出。** 目前 0 筆——這是整件事最大的缺口。")
L.append("網頁檢查器下方會產生一列 CSV，上架前貼到這裡；上架後回填 `actual_verdict`、`actual_diff`、`hit`。")
L.append("")
L.append("新增分頁 `web_predictions`，A1 貼這一行，其餘留空：")
L.append("")
L.append("```")
L.append("\t".join(hdr("web_predictions")))
L.append("```")
L.append("")
L.append("---")
L.append("")
L.append("## 做完之後一定要確認")
L.append("")
L.append("**這段連線模式目前只在模擬資料上測過，真實試算表還沒接過**（因為分頁還不存在）。")
L.append("所以建好之後務必跑一次驗證，不要直接當它會動：")
L.append("")
L.append("```")
L.append("python verify_live.py")
L.append("```")
L.append("")
L.append("它會把試算表讀到的資料跟本機快照逐欄比對，列出：")
L.append("")
L.append("- 哪個分頁根本不存在（**gviz 在找不到分頁時不會報錯，會默默回傳第一個分頁**，所以一定要靠欄名簽章判斷）")
L.append("- 哪些欄位「快照有值、試算表讀到卻是空的」——那就是 Google 的型別推斷吃掉了資料")
L.append("")
L.append("然後開 `http://localhost:8080`，標頭要顯示 **● 連線中．讀取試算表最新資料**。")
L.append("如果顯示 **○ 離線快照**，旁邊那行小字會寫為什麼連不上。")
L.append("")
L.append("### 關於 `headers=1`")
L.append("")
L.append("網頁和 `verify_live.py` 讀表時都會帶 `&headers=1`。這不是保險，是必要的：")
L.append("gviz 會依整欄的多數型別把少數派清成空字串，")
L.append("而第一列那排英文欄名正好夾在一堆數字欄上面——不指定 `headers=1` 就會被整排吃掉。")
L.append("（實測：節目基準頁第 3 列的「長影片數」「女性比例中位數」等中文欄名，就是這樣被清成空白的。）")
L.append("")
if warn:
    L.append("### 已知混型別的欄位（先看一眼）")
    L.append("")
    L.append("gviz 匯出 CSV 時會依整欄的多數型別推斷，少數派有可能被清成空白。")
    L.append("總表裡這幾欄數字與文字混用：")
    L.append("")
    L.append("| 欄位 | 數字格 | 文字格 | 少數派 |")
    L.append("|---|---:|---:|---|")
    for k, n, t, m in warn:
        L.append("| `%s` | %d | %d | %s |" % (k, n, t, m))
    L.append("")
    L.append("網頁目前沒有用到這幾欄去算任何東西，所以就算被清掉也不影響結果；")
    L.append("之後若要拿它們做計算，先到試算表把該欄格式設成「純文字」。")
    L.append("")

open(OUT, "w", encoding="utf-8").write("\n".join(L))
print("wrote %s  (%d lines, %d mixed-type cols)" % (OUT, len(L), len(warn)))
