# Google 試算表：要加的 6 個分頁

目標是**網頁直接讀試算表**，不是在雲端放一份會過期的複本。
所以這 6 個分頁只放一條參照公式，你照舊只改原本的「總表」，網頁下次載入就看得到。

> 試算表 ID：`1nvV2Q4V9cSLC_xyPC1tUUgj-h4tBPs_REN6lObyxqpY`
> 這組公式已經驗過：Google 版的公式全部保留，而且 `總表!$AQ$5:$AQ$500` 這類範圍已經拉到第 500 列，新增的列會自動算進去。

## 為什麼第一列要用英文欄名

這份表一週內就從 11/25 版變成 12/03 v2，說明頁 r023 還寫著「有 3 筆的 A、B 跟 11/25 版相反」。
網頁如果按欄位位置讀，你下次在總表插一欄，整頁就壞了。
認英文 key 之後，中文欄名怎麼改、欄位怎麼搬都不影響——**只有新增或刪除欄位才需要回來改這一列**。

---

## web_videos

每支長影片一列。總表第 4 列是中文欄名，資料從第 5 列開始。

**1. 新增一個分頁，命名為 `web_videos`（名稱要一模一樣，網頁是按名字找的）**

**2. 貼到 A1**（複製下面整行，Google 試算表會自動依 Tab 分欄）

```
video_id	group	show	ep	title_a	publish_date	days_live	days_bucket	views	impressions	ctr	avg_view_duration	video_length	avg_view_pct	subs_delta	subs_per_1k	nonsub_views	likes	comments	shares	engagement_rate	engagement_vs_median	top_age	female_pct	male_pct	ta_shift	thumb_a	a_share	title_b	thumb_b	b_share	diff	verdict	ref_level	test_scope	same_direction	confound_check	confound_note	axis	subvar	a_value	b_value	traits	hypothesis	predicted	predict_hit	next_decision	record_type	source
```

**3. 貼到 A2**

```
=ARRAYFORMULA(IF(總表!A5:AW500="","",總表!A5:AW500))
```

共 49 欄。

---

## web_rules

10 條原則。支持數／反例數本來就是 COUNTIF 公式，會跟著總表自動更新。

**1. 新增一個分頁，命名為 `web_rules`（名稱要一模一樣，網頁是按名字找的）**

**2. 貼到 A1**（複製下面整行，Google 試算表會自動依 Tab 分欄）

```
rule_id	scope	statement	support_eps	counter_eps	support_n	support_ref_n	support_thumbonly_n	support_confounded_n	counter_n	confidence_label	next_test	updated	source
```

**3. 貼到 A2**

```
=ARRAYFORMULA(IF('TA 特性清單'!A4:N200="","",'TA 特性清單'!A4:N200))
```

共 14 欄。

---

## web_shows

7 個節目的 TA 中位數。

**1. 新增一個分頁，命名為 `web_shows`（名稱要一模一樣，網頁是按名字找的）**

**2. 貼到 A1**（複製下面整行，Google 試算表會自動依 Tab 分欄）

```
group	n_videos	female_median	top_age	engagement_median	ctr_median	subs_per_1k_median
```

**3. 貼到 A2**

```
=ARRAYFORMULA(IF(節目基準!A4:G100="","",節目基準!A4:G100))
```

共 7 欄。

---

## web_axes

只取第一塊（主軸 × 子變數）。第 19 列以下那塊「主軸 × 節目」不要拉進來。

**1. 新增一個分頁，命名為 `web_axes`（名稱要一模一樣，網頁是按名字找的）**

**2. 貼到 A1**（複製下面整行，Google 試算表會自動依 Tab 分欄）

```
axis	subvar	tests	referenceable	decided	tie	tie_rate
```

**3. 貼到 A2**

```
=ARRAYFORMULA(IF(主軸統計!A4:G17="","",主軸統計!A4:G17))
```

共 7 欄。

---

## web_meta

說明頁那幾個門檻參數。兩欄就好。

| 儲存格 | 內容 |
|---|---|
| A1 | `key` |
| B1 | `value` |
| A2 | `as_of` |
| B2 | `=TEXT('說明'!C4,"yyyy-mm-dd")` |
| A3 | `min_views_reject` |
| B3 | `=TO_TEXT('說明'!C5)` |
| A4 | `min_views_ref` |
| B4 | `=TO_TEXT('說明'!C6)` |
| A5 | `win_threshold` |
| B5 | `=TO_TEXT('說明'!C7)` |
| A6 | `ab_sum_min` |
| B6 | `=TO_TEXT('說明'!C8)` |

---

## web_predictions

**事前登記用，只進不出。** 目前 0 筆——這是整件事最大的缺口。
網頁檢查器下方會產生一列 CSV，上架前貼到這裡；上架後回填 `actual_verdict`、`actual_diff`、`hit`。

新增分頁 `web_predictions`，A1 貼這一行，其餘留空：

```
logged_at	group	ep	video_id	title_a	thumb_a	title_b	thumb_b	rules_hit	predicted_winner	confidence_pct	rationale	actual_verdict	actual_diff	hit	logged_by
```

---

## 做完之後一定要確認

**這段連線模式目前只在模擬資料上測過，真實試算表還沒接過**（因為分頁還不存在）。
所以建好之後務必跑一次驗證，不要直接當它會動：

```
python verify_live.py
```

它會把試算表讀到的資料跟本機快照逐欄比對，列出：

- 哪個分頁根本不存在（**gviz 在找不到分頁時不會報錯，會默默回傳第一個分頁**，所以一定要靠欄名簽章判斷）
- 哪些欄位「快照有值、試算表讀到卻是空的」——那就是 Google 的型別推斷吃掉了資料

然後開 `http://localhost:8080`，標頭要顯示 **● 連線中．讀取試算表最新資料**。
如果顯示 **○ 離線快照**，旁邊那行小字會寫為什麼連不上。

### 關於 `headers=1`

網頁和 `verify_live.py` 讀表時都會帶 `&headers=1`。這不是保險，是必要的：
gviz 會依整欄的多數型別把少數派清成空字串，
而第一列那排英文欄名正好夾在一堆數字欄上面——不指定 `headers=1` 就會被整排吃掉。
（實測：節目基準頁第 3 列的「長影片數」「女性比例中位數」等中文欄名，就是這樣被清成空白的。）
