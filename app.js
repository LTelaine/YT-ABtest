/* ══════════════════════════════════════════════════════════════
   醍醐WAY 觀眾地圖
   所有比對在瀏覽器內完成，草稿與圖片不送出。
   畫面狀態全部放在 hash route，所以每一步都能用網址直接打開，
   返回也直接交給瀏覽器 history。主題和草稿不放進網址。
   ══════════════════════════════════════════════════════════════ */
'use strict';

var CFG = {
  sheetId: '1nvV2Q4V9cSLC_xyPC1tUUgj-h4tBPs_REN6lObyxqpY',
  tabs: { videos: 'web_videos', rules: 'web_rules', shows: 'web_shows', axes: 'web_axes', meta: 'web_meta' },
  timeoutMs: 12000
};
var CHANNEL = '全頻道';
var DATA = null, OBS = {}, SOURCE = null, BOOTED = false;

/* ---------------------------------------------------------------- utils */
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
function num(v) { var x = parseFloat(v); return isFinite(x) ? x : null; }
function pct(v, d) { var x = num(v); return x == null ? '—' : (x * 100).toFixed(d == null ? 1 : d) + '%'; }
function pp(v, d) { var x = num(v); return x == null ? '—' : (x >= 0 ? '+' : '') + (x * 100).toFixed(d == null ? 1 : d); }
function yt(id) { return 'https://www.youtube.com/watch?v=' + encodeURIComponent(id); }
function uniq(a) { var s = {}, o = []; a.forEach(function (x) { if (x && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
function esc(s) { return String(s == null ? '' : s); }
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
function del(k) { try { localStorage.removeItem(k); } catch (e) { } }

/* ---------------------------------------------------------------- 主題 */
/* 切換只改 data-theme，不重畫任何畫面——所以選取的節目、篩選條件、
   正在編輯的草稿（含已上傳的圖）全部原封不動留著。 */
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  var b = $('#themeLabel');
  if (b) b.textContent = t === 'dark' ? 'Light' : 'Dark';
  var m = $('#themeBtn');
  if (m) m.setAttribute('aria-label', '切換到' + (t === 'dark' ? '淺色' : '深色') + '主題');
}
function initTheme() {
  var saved = store('tdw-theme');
  var sys = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  applyTheme(saved === 'dark' || saved === 'light' ? saved : sys);
  var btn = $('#themeBtn');
  if (btn) btn.addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next); store('tdw-theme', next);
  });
}

/* ------------------------------------------------------------ CSV / 型別 */
var NUMERIC = {};
('days_live views impressions ctr avg_view_pct subs_delta subs_per_1k nonsub_views ' +
 'likes comments shares engagement_rate engagement_vs_median female_pct male_pct ' +
 'ta_shift a_share b_share diff support_n support_ref_n support_thumbonly_n ' +
 'support_confounded_n counter_n n_videos female_median engagement_median ' +
 'ctr_median subs_per_1k_median tests referenceable decided tie tie_rate ' +
 'min_views_reject min_views_ref win_threshold ab_sum_min').split(' ')
  .forEach(function (k) { NUMERIC[k] = 1; });

function toNum(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') return v;
  var s = String(v).trim().replace(/,/g, '');
  if (s === '') return '';
  var isPct = /%$/.test(s);
  if (isPct) s = s.slice(0, -1);
  var x = parseFloat(s);
  if (!isFinite(x)) return v;
  return isPct ? x / 100 : x;
}
function toDate(v) {
  if (v === '' || v == null) return '';
  var s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var sl = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/.exec(s);
  if (sl) return sl[1] + '-' + ('0' + sl[2]).slice(-2) + '-' + ('0' + sl[3]).slice(-2);
  var n = parseFloat(s.replace(/,/g, ''));
  if (isFinite(n) && n > 20000 && n < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
  }
  return s;
}
function parseCSV(text) {
  var rows = [], row = [], cur = '', q = false, i = 0;
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  while (i < text.length) {
    var c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; }
      cur += c; i++; continue;
    }
    if (c === '"') { q = true; i++; continue; }
    if (c === ',') { row.push(cur); cur = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; continue; }
    cur += c; i++;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function csvToObjects(text) {
  var rows = parseCSV(text);
  if (!rows.length) return [];
  var hdr = rows[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    var o = {}, any = false;
    for (var c = 0; c < hdr.length; c++) {
      if (!hdr[c]) continue;
      var raw = rows[r][c] == null ? '' : String(rows[r][c]).trim();
      if (raw !== '') any = true;
      o[hdr[c]] = NUMERIC[hdr[c]] ? toNum(raw) : raw;
    }
    if (any) out.push(o);
  }
  return out;
}

/* --------------------------------------------------- 衍生（live / 快照共用） */
function deriveCases(videos) {
  var cases = [];
  videos.forEach(function (v) {
    var raw = String(v.traits == null ? '' : v.traits).trim();
    if (!raw) return;
    raw.replace(/；/g, ';').split(';').forEach(function (tok) {
      tok = tok.trim();
      if (tok.length < 4) return;
      var rid = tok.slice(0, 3), sign = tok.charAt(3);
      if (sign !== '+' && sign !== '-') return;
      cases.push({
        rule_id: rid, polarity: sign === '+' ? 'support' : 'counter',
        video_id: v.video_id, group: v.group, ep: v.ep,
        title_a: v.title_a, thumb_a: v.thumb_a, title_b: v.title_b, thumb_b: v.thumb_b,
        a_share: v.a_share, b_share: v.b_share, diff: v.diff, verdict: v.verdict,
        ref_level: v.ref_level, test_scope: v.test_scope,
        confound_check: v.confound_check, axis: v.axis, subvar: v.subvar,
        a_value: v.a_value, b_value: v.b_value, hypothesis: v.hypothesis
      });
    });
  });
  return cases;
}
function computeRuleStats(rules, cases) {
  rules.forEach(function (r) {
    var sup = 0, cnt = 0, gaps = [];
    cases.forEach(function (c) {
      if (c.rule_id !== r.rule_id) return;
      if (c.polarity === 'counter') { cnt++; return; }
      sup++;
      if (String(c.confound_check).indexOf('變因太多') >= 0) return;
      var g = parseFloat(c.diff);
      if (isFinite(g)) gaps.push(Math.abs(g));
    });
    r.support_n_calc = sup; r.counter_n_calc = cnt; r.mean_gap_n = gaps.length;
    r.mean_gap_support = gaps.length
      ? Math.round(gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length * 1e4) / 1e4 : '';
    if (r.support_n === '' || r.support_n == null) r.support_n = sup;
    if (r.counter_n === '' || r.counter_n == null) r.counter_n = cnt;
    r.scopeShows = String(r.scope) === '全站' ? null : String(r.scope).split(/[／\/]/).map(function (s) { return s.trim(); });
    var o = OBS[r.rule_id] || {};
    r.obsName = o.name || r.rule_id;
    r.obsQ = o.question || r.statement;
    r.obsKind = o.kind || 'audience';
  });
}
function normalize(d) {
  d.videos.forEach(function (v) {
    v.publish_date = toDate(v.publish_date);
    v.has_ab = !!(String(v.title_b || '').trim() || String(v.thumb_b || '').trim());
    v.has_result = !!(String(v.a_share) !== '' && String(v.b_share) !== '' && v.a_share != null && v.b_share != null);
  });
  d.rule_cases = deriveCases(d.videos);
  computeRuleStats(d.rules, d.rule_cases);
  if (!d.meta.scope) d.meta.scope = {};
  return d;
}

/* ---------------------------------------------------------------- 載入 */
function withTimeout(p, ms, what) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { rej(new Error(what + ' 逾時')); }, ms);
    p.then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
  });
}
/* headers=1 不能省：gviz 會依整欄多數型別把少數派清成空字串，
   第一列那排英文欄名正好夾在數字欄上面，不指定就會被整排吃掉。 */
function gvizUrl(id, tab) {
  return 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) +
    '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent(tab);
}
/* 分頁不存在時 gviz 不報錯，會默默回傳第一個分頁，所以每個分頁都驗專屬欄名。 */
var SIG = { videos: 'video_id', rules: 'rule_id', shows: 'group', axes: 'axis', meta: 'key' };

function loadLive(id) {
  var names = ['videos', 'rules', 'shows', 'axes', 'meta'];
  return withTimeout(Promise.all(names.map(function (n) {
    var tab = CFG.tabs[n];
    return fetch(gvizUrl(id, tab), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(tab + ' HTTP ' + r.status); return r.text(); })
      .then(function (t) {
        if (/^\s*</.test(t)) throw new Error(tab + '：試算表沒有開放檢視');
        var rows = csvToObjects(t);
        if (!rows.length || !rows[0].hasOwnProperty(SIG[n])) {
          throw new Error('找不到「' + tab + '」分頁（或第一列不是英文欄名）');
        }
        return rows;
      });
  })), CFG.timeoutMs, '連線試算表').then(function (parts) {
    var d = {}; names.forEach(function (n, i) { d[n] = parts[i]; });
    var m = {}; (d.meta || []).forEach(function (r) { if (r.key) m[r.key] = r.value; });
    d.meta = {
      as_of: m.as_of || '', min_views_reject: toNum(m.min_views_reject),
      min_views_ref: toNum(m.min_views_ref), win_threshold: toNum(m.win_threshold),
      ab_sum_min: toNum(m.ab_sum_min), source_sheet: id,
      generated: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    return d;
  });
}
function loadSnapshot() {
  return fetch('data/snapshot.json', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function loadObs() {
  var a = fetch('data/observations.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : { observations: [] }; })
    .then(function (j) { (j.observations || []).forEach(function (o) { OBS[o.rule_id] = o; }); })
    .catch(function () { });
  var b = fetch('data/shows.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (j) { SHOWNAME = j.names || {}; if (j.channel) CHANNEL_NAME = j.channel; })
    .catch(function () { });
  return Promise.all([a, b]);
}

/* 節目的完整名稱。data/shows.json 裡沒填就沿用短名。 */
var SHOWNAME = {}, CHANNEL_NAME = '醍醐WAY';
function showName(g) {
  if (g === CHANNEL) return CHANNEL_NAME;
  return (SHOWNAME[g] || '').trim() || g;
}

/* 這個節目（或全頻道）做過幾次 A/B、有幾支長影片 */
function counts(g) {
  var vs = g === CHANNEL ? DATA.videos : DATA.videos.filter(function (v) { return v.group === g; });
  return { videos: vs.length, ab: vs.filter(function (v) { return v.has_ab; }).length };
}

/* T03- 這種代碼沒人看得懂。換成觀察的名字，原標記留在後面。 */
function traitsLabel(t) {
  var raw = String(t || '').trim();
  if (!raw) return '尚未標註';
  var names = [], re = /T(\d+)\s*([+-])?/g, m;
  while ((m = re.exec(raw)) !== null) {
    var r = ruleById('T' + m[1]);
    names.push((r ? r.obsName : 'T' + m[1]) +
      (m[2] === '-' ? '（反例）' : m[2] === '+' ? '（支持）' : ''));
  }
  return names.length ? names.join('、') + '　' + raw : raw;
}

function boot() {
  initTheme();
  var q = new URLSearchParams(location.search);
  var id = q.get('sheet') || CFG.sheetId, off = q.get('offline') === '1';
  var first = off ? Promise.reject(new Error('網址指定了 offline=1')) : loadLive(id);
  return loadObs().then(function () {
    return first.then(function (d) {
      SOURCE = { kind: 'live', note: '直接讀試算表的 web_* 分頁。' };
      return d;
    }).catch(function (e) {
      return loadSnapshot().then(function (d) {
        SOURCE = { kind: 'snapshot', note: off ? '網址指定離線模式。' : '連不上試算表：' + e.message };
        return d;
      });
    });
  }).then(function (d) {
    DATA = normalize(d);
    BOOTED = true;
    renderChrome();
    buildShowRail();
    buildCaseFilters();
    buildCompare();
    bindSheet();
    window.addEventListener('hashchange', route);
    var wasNarrow = isNarrow();
    window.addEventListener('resize', function () {
      if (isNarrow() !== wasNarrow) { wasNarrow = isNarrow(); route(); }
    });
    route();
  }).catch(function (e) {
    $('#main').innerHTML = '<div class="err"><b>讀不到資料。</b>' + esc(e.message) +
      '<br>這一頁必須透過 http 開啟，雙擊 index.html（file://）瀏覽器會擋住資料讀取。' +
      '請執行 <code>python -m http.server 8080</code>，再開 http://localhost:8080 。</div>';
  });
}

/* ---------------------------------------------------------------- 頁首 */
function renderChrome() {
  var s = DATA.meta.scope || {}, live = SOURCE.kind === 'live';
  $('#asOf').textContent = '資料更新至 ' + (DATA.meta.as_of || '—') +
    (live ? '' : '｜離線快照');
  var b = clear($('#syncBody'));
  function line(t) { var p = el('p', null, null); p.innerHTML = t; p.style.margin = '0 0 6px'; b.appendChild(p); }
  line('資料來源：' + (live ? '<b>即時連線</b>　' : '<b>離線快照</b>　') + esc(SOURCE.note));
  line('A/B 測試共 <b>' + (s.ab_total || 0) + '</b> 筆（上架 ' + (s.ab_range || [])[0] + '–' + (s.ab_range || [])[1] +
    '），其中 <b>' + (s.ab_with_result || 0) + '</b> 筆已回填觀看時間占比，' + (s.ab_pending_result || 0) + ' 筆太新還沒有結果。');
  line('規則的分母是另一批：<b>' + (s.labelled || 0) + '</b> 筆已標註測試（上架 ' + (s.labelled_range || [])[0] +
    '–' + (s.labelled_range || [])[1] + '，' + ((s.rules_updated || [])[0] || '') + ' 歸納），其中 <b>' +
    (s.traited || 0) + '</b> 筆帶 T0x 規則標記。另有 ' + (s.unlabelled || 0) + ' 筆 A/B 尚未標註。');
  line('CTR 的連續報表期為 ' + (s.ctr_report_range || [])[0] + ' 至 ' + (s.ctr_report_range || [])[1] +
    '；11/25 之後上架的集數取自 Reach Report，統計區間不同，節目基準的 CTR 中位數兩者混用，跨集比較要注意。');
  line('A/B 的數字一律是 YouTube「測試與比較」的<b>觀看時間占比</b>，不是點擊率。YouTube 不提供分版本的曝光與 CTR。');
  line('試算表分頁：<code>web_videos</code> <code>web_rules</code> <code>web_shows</code> <code>web_axes</code> <code>web_meta</code> <code>web_predictions</code>');
}

/* ---------------------------------------------------------------- 路由 */
function parseHash() {
  var h = location.hash.replace(/^#/, '') || '/map';
  var qi = h.indexOf('?'), qs = '';
  if (qi >= 0) { qs = h.slice(qi + 1); h = h.slice(0, qi); }
  return { seg: h.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs) };
}
function go(h) { location.hash = h; }
function route() {
  if (!BOOTED) return;
  var r = parseHash(), v = r.seg[0] || 'map';
  $$('.view').forEach(function (n) { n.classList.remove('on'); });
  $$('.mainnav a').forEach(function (a) { a.classList.remove('on'); });
  if (v === 'cases' || v === 'case') {
    $('#view-cases').classList.add('on');
    $('[data-nav=cases]').classList.add('on');
    if (v === 'case') showCaseDetail(r.seg[1], r.q.get('from'));
    else { $('#caseDetail').style.display = 'none'; $('#caseBrowser').style.display = ''; applyCaseQuery(r.q); }
  } else if (v === 'compare') {
    $('#view-compare').classList.add('on');
    $('[data-nav=compare]').classList.add('on');
    var seed = r.q.get('seed');
    if (seed) { seedCompare(seed); go('/compare'); return; }
  } else {
    $('#view-map').classList.add('on');
    $('[data-nav=map]').classList.add('on');
    renderMap(r.seg[1] || CHANNEL, r.seg[2] || null);
  }
  /* 只是在同一張地圖上換一條觀察，不要把人彈回頁首。 */
  var key = v + '|' + (r.seg[1] || '');
  if (key !== LASTKEY) window.scrollTo(0, 0);
  LASTKEY = key;
}
var LASTKEY = null;

/* ---------------------------------------------------------------- 節目列 */
function groups() { return DATA.shows.map(function (s) { return s.group; }); }
function buildShowRail() {
  var rail = clear($('#showRail'));
  function btn(label, g) {
    var b = el('button', null, label);
    b.type = 'button'; b.dataset.g = g;
    b.addEventListener('click', function () { go('/map/' + encodeURIComponent(g)); });
    rail.appendChild(b);
  }
  btn(CHANNEL, CHANNEL);
  rail.appendChild(el('span', 'sep'));
  groups().forEach(function (g) { btn(showName(g), g); });
}

/* 這條觀察適用於這個節目嗎 */
function appliesTo(rule, g) {
  if (g === CHANNEL) return !rule.scopeShows;
  return !rule.scopeShows || rule.scopeShows.indexOf(g) >= 0;
}
function rulesFor(g) {
  var mine = [], borrowed = [];
  DATA.rules.forEach(function (r) {
    (appliesTo(r, g) ? mine : borrowed).push(r);
  });
  return { mine: mine, borrowed: borrowed };
}

/* ---------------------------------------------------------------- 地圖 */
var SVGNS = 'http://www.w3.org/2000/svg';
function sv(t, a) {
  var n = document.createElementNS(SVGNS, t);
  for (var k in a) if (a.hasOwnProperty(k)) n.setAttribute(k, a[k]);
  return n;
}
var LAYOUT = {
  wide: {
    vb: '-115 0 990 620', cx: 380, cy: 300, gap: 38, off: 15, hit: 16,
    orbits: [
      { rx: 148, ry: 76, rot: -16, dash: false },
      { rx: 236, ry: 122, rot: 13, dash: false },
      { rx: 322, ry: 168, rot: -5, dash: true }
    ],
    angIn: [205, 335, 145, 30, 250, 95, 290, 170],
    angOut: [162, 18, 212, 342, 128, 58]
  },
  /* 手機：軌道收小、字放大，而且只畫適用於這個節目的觀察。
     借來的想法交給下面的清單，塡進 390px 寬只會擠成一團。 */
  narrow: {
    vb: '0 0 430 380', cx: 215, cy: 140, gap: 0, off: 11, hit: 22,
    orbits: [
      { rx: 78, ry: 44, rot: -16, dash: false },
      { rx: 128, ry: 72, rot: 13, dash: false },
      { rx: 174, ry: 100, rot: -5, dash: true }
    ],
    angIn: [200, 340, 150, 25, 255, 100, 285, 165],
    angOut: [160, 20, 210, 340, 130, 55],
    hideBorrowed: true
  }
};
function isNarrow() { return window.innerWidth <= 620; }
/* 節點大小一律相同：T08 這種「測試方法的結論」支持次數最多，
   用大小表示證據量會讓它在每個節目都最顯眼，但它根本不是觀眾特性。
   焦點交給選取樣式，證據數字放右側閱讀區。 */
var NR = 5.2;

function ellipsePt(cx, cy, o, deg) {
  var t = deg * Math.PI / 180, rot = o.rot * Math.PI / 180;
  var x = o.rx * Math.cos(t), y = o.ry * Math.sin(t);
  return { x: cx + x * Math.cos(rot) - y * Math.sin(rot), y: cy + x * Math.sin(rot) + y * Math.cos(rot) };
}

function renderMap(g, ruleId) {
  if (groups().indexOf(g) < 0 && g !== CHANNEL) g = CHANNEL;
  $$('#showRail button').forEach(function (b) { b.classList.toggle('on', b.dataset.g === g); });

  var rs = rulesFor(g);
  var svg = clear($('#orbit'));
  var L = isNarrow() ? LAYOUT.narrow : LAYOUT.wide;
  var ORBITS = L.orbits;
  var CX = L.cx, CY = L.cy;
  svg.setAttribute('viewBox', L.vb);
  svg.setAttribute('class', (isNarrow() ? 'narrow' : '') + (ruleId ? ' hassel' : ''));

  ORBITS.forEach(function (o) {
    svg.appendChild(sv('ellipse', {
      cx: CX, cy: CY, rx: o.rx, ry: o.ry, class: 'orb' + (o.dash ? ' dash' : ''),
      transform: 'rotate(' + o.rot + ' ' + CX + ' ' + CY + ')'
    }));
  });

  /* 內兩圈放適用的觀察，外圈（虛線）放只在別的節目測過的 */
  var placed = [];
  rs.mine.forEach(function (r, i) {
    var o = ORBITS[i % 2 === 0 ? 0 : 1];
    placed.push({ rule: r, p: ellipsePt(CX, CY, o, L.angIn[i % L.angIn.length]), borrowed: false });
  });
  var drift = [];
  if (!L.hideBorrowed) {
    rs.borrowed.forEach(function (r, i) {
      var a0 = L.angOut[i % L.angOut.length];
      placed.push({ rule: r, p: ellipsePt(CX, CY, ORBITS[2], a0), borrowed: true, drift: true, a0: a0 });
      drift.push({ rule: r, a0: a0 });
    });
  }
  /* 沿橢圓軌道的路徑用 CSS 寫不出來，所以把一圈切成 24 段，
     每段算出相對起點的位移，當場產一組 keyframes。
     整組 g 平移，所以點、文字、點擊範圍會一起走，不會跩掉。 */
  if (drift.length) {
    var css = '';
    drift.forEach(function (d) {
      var p0 = ellipsePt(CX, CY, ORBITS[2], d.a0), steps = [];
      for (var k = 0; k <= 24; k++) {
        var q = ellipsePt(CX, CY, ORBITS[2], d.a0 + k * 15);
        steps.push('  ' + ((k / 24) * 100).toFixed(4) + '%{transform:translate(' +
          (q.x - p0.x).toFixed(2) + 'px,' + (q.y - p0.y).toFixed(2) + 'px)}');
      }
      css += '@keyframes drift-' + d.rule.rule_id + '{\n' + steps.join('\n') + '\n}\n';
    });
    var st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    st.textContent = css;
    svg.appendChild(st);
  }

  /* 標籤去碰撞：同一側依 y 排序，強制最小間距 */
  if (isNarrow()) {
    placed.forEach(function (n) { n.ly = n.p.y; });   // 窄幅不畫標籤，不用排列
  } else {
    ['L', 'R'].forEach(function (side) {
      var arr = placed.filter(function (n) { return (n.p.x < CX ? 'L' : 'R') === side; })
        .sort(function (a, b) { return a.p.y - b.p.y; });
      var last = -1e9;
      arr.forEach(function (n) {
        n.ly = Math.max(n.p.y, last + L.gap);
        last = n.ly;
      });
    });
  }

  var narrow = isNarrow();
  var VBX = parseFloat(L.vb.split(' ')[0]);
  var VBW = parseFloat(L.vb.split(' ')[2]);
  placed.forEach(function (n) {
    var right = n.p.x >= CX;
    var sel = n.rule.rule_id === ruleId;
    var label = n.rule.obsName;
    var meta = n.borrowed
      ? '來源 ' + n.rule.scope
      : '支持 ' + n.rule.support_n + '　反例 ' + (n.rule.counter_n || 0);

    var anchor = right ? 'start' : 'end';
    var lx = n.p.x + (right ? L.off : -L.off);

    var gnode = sv('g', {
      class: 'g-node' + (n.borrowed || n.rule.obsKind === 'method' ? ' method' : '') +
        (n.drift ? ' drift' : '') + (sel ? ' on' : '')
    });
    /* 繞行的節點不畫從中心出發的連線：整組平移時，
       線的起點會跟著脱離中心。它們本來也不屬於這個節目。 */
    if (!n.drift) {
      gnode.appendChild(sv('line', { x1: CX, y1: CY, x2: n.p.x, y2: n.p.y, class: 'spoke' + (sel ? ' on' : '') }));
    }
    if (n.drift) gnode.style.animationName = 'drift-' + n.rule.rule_id;
    gnode.appendChild(sv('circle', { cx: n.p.x, cy: n.p.y, r: NR + 7.5, class: 'ndring' }));
    gnode.appendChild(sv('circle', { cx: n.p.x, cy: n.p.y, r: NR, class: 'nd' }));

    /* 窄幅：只有選取中的節點帶文字，而且固定在軌道下方的說明列。
       六七個標籤塞進 390px 一定會疊，要找哪一條請用下面的清單。 */
    var t = null, m = null;
    if (!narrow) {
      t = sv('text', { x: lx, y: n.ly + 1, class: 'ndlabel', 'text-anchor': anchor });
      t.textContent = label;
      gnode.appendChild(t);
      m = sv('text', { x: lx, y: n.ly + 17, class: 'ndmeta', 'text-anchor': anchor });
      m.textContent = meta;
      gnode.appendChild(m);
    } else if (sel) {
      var ct2 = sv('text', { x: CX, y: 330, class: 'ndlabel', 'text-anchor': 'middle' });
      ct2.textContent = label;
      gnode.appendChild(ct2);
      var cm2 = sv('text', { x: CX, y: 354, class: 'ndmeta', 'text-anchor': 'middle' });
      cm2.textContent = meta;
      gnode.appendChild(cm2);
    }

    /* 量過再夾：中文、英文、全形標點寬度都不一樣，用字數估寬度一定會錯。 */
    if (!narrow) {
      var dx = 0;
      [t, m].forEach(function (el2) {
        var bb; try { bb = el2.getBBox(); } catch (e) { return; }
        if (!bb || !bb.width) return;
        if (bb.x < VBX + 4) dx = Math.max(dx, VBX + 4 - bb.x);
        else if (bb.x + bb.width > VBX + VBW - 4) dx = Math.min(dx, (VBX + VBW - 4) - (bb.x + bb.width));
      });
      if (dx) {
        lx += dx;
        t.setAttribute('x', lx);
        m.setAttribute('x', lx);
      }
    }

    if (!narrow && n.ly !== n.p.y) {
      gnode.appendChild(sv('line', { x1: n.p.x + (right ? NR + 2 : -(NR + 2)), y1: n.p.y, x2: lx - (right ? 3 : -3), y2: n.ly - 4, class: 'spoke' }));
    }
    svg.appendChild(gnode);
    var hit = sv('circle', { cx: n.p.x, cy: n.p.y, r: L.hit, class: 'ndhit' });
    gnode.appendChild(hit);
    gnode.style.cursor = 'pointer';
    gnode.addEventListener('click', function () {
      go('/map/' + encodeURIComponent(g) + '/' + n.rule.rule_id);
    });
  });

  svg.appendChild(sv('circle', { cx: CX, cy: CY, r: 25, class: 'corering' }));
  svg.appendChild(sv('circle', { cx: CX, cy: CY, r: 13, class: 'core' }));
  var ct = sv('text', { x: CX, y: CY + (isNarrow() ? 112 : 58), class: 'coretext' });
  ct.textContent = showName(g);
  svg.appendChild(ct);
  var cs = sv('text', { x: CX, y: CY + (isNarrow() ? 134 : 79), class: 'coresub' });
  var cnt = counts(g);
  cs.textContent = cnt.ab + ' 次測試／' + cnt.videos + ' 支長影片';
  svg.appendChild(cs);

  $('#mapHint').textContent = ruleId
    ? '點其他節點換一條觀察；淡掉的是只在別的節目測過的'
    : '點一個節點，依據會從下方展開';

  renderReadPane(g, ruleId);
  renderObsList(g, ruleId);
}

function showRow(g) { return DATA.shows.filter(function (s) { return s.group === g; })[0] || null; }

function renderReadPane(g, ruleId) {
  var pane = clear($('#readPane'));
  var rule = ruleId ? DATA.rules.filter(function (r) { return r.rule_id === ruleId; })[0] : null;

  /* ── 1. 誰在看 ───────────────────────────────── */
  pane.appendChild(el('p', 'rp-kicker', '誰在看'));
  pane.appendChild(el('h2', 'rp-title', g === CHANNEL ? CHANNEL_NAME + ' 全頻道' : showName(g)));

  var sec = el('div', 'rp-sec');
  if (g === CHANNEL) {
    var tot = DATA.shows.reduce(function (a, s) { return a + (num(s.n_videos) || 0); }, 0);
    pane.appendChild(el('p', 'rp-note', '七個節目合計 ' + tot + ' 支長影片。各節目的觀眾差很多，下面挑節目看會比較準。'));
    DATA.shows.forEach(function (s) {
      var m = el('div', 'metric');
      var k = el('div', 'm-k', showName(s.group));
      k.appendChild(el('i', null, s.n_videos + ' 支影片｜主要年齡層 ' + (s.top_age || '—')));
      m.appendChild(k);
      m.appendChild(el('div', 'm-v num', pct(s.female_median, 1)));
      sec.appendChild(m);
    });
    sec.insertBefore(el('p', 'rp-h', '各片女性比例中位數'), sec.firstChild);
  } else {
    var s = showRow(g) || {};
    var abN = DATA.videos.filter(function (v) { return v.group === g && v.has_ab; }).length;
    pane.appendChild(el('p', 'rp-note', '統計涵蓋 ' + (s.n_videos || 0) + ' 支長影片（自發布以來，資料截至 ' +
      DATA.meta.as_of + '），其中做過 A/B 的有 ' + abN + ' 次。'));
    sec.appendChild(el('p', 'rp-h', '觀眾輪廓'));
    function met(k, sub, v) {
      var m = el('div', 'metric'), kk = el('div', 'm-k', k);
      if (sub) kk.appendChild(el('i', null, sub));
      m.appendChild(kk); m.appendChild(el('div', 'm-v num', v));
      sec.appendChild(m);
    }
    met('主要年齡層', (s.n_videos || 0) + ' 支影片中最常見', s.top_age || '—');
    met('各片女性比例中位數', (s.n_videos || 0) + ' 支影片', pct(s.female_median, 1));
    met('觀看互動率中位數', '（喜歡＋留言＋分享）÷ 觀看次數', pct(s.engagement_median, 2));
    var cr = (DATA.meta.scope || {}).ctr_report_range || [];
    met('CTR 中位數', '報表期 ' + cr[0] + '–' + cr[1] + '，混有 11/25 後的 Reach Report',
      s.ctr_median === '' || s.ctr_median == null ? '資料不足' : pct(s.ctr_median, 2));
    met('每千次觀看訂閱數', '中位數', num(s.subs_per_1k_median) == null ? '—' : num(s.subs_per_1k_median).toFixed(2));
  }
  pane.appendChild(sec);

  /* ── 2. 我們觀察到什麼 ───────────────────────── */
  var rs = rulesFor(g);
  var sec2 = el('div', 'rp-sec');
  sec2.appendChild(el('p', 'rp-h', '我們觀察到什麼'));
  rs.mine.forEach(function (r) {
    var b = el('button', 'obsrow' + (r.rule_id === ruleId ? ' on' : ''));
    b.type = 'button';
    var n = el('div', 'o-n', r.obsName);
    if (r.obsKind === 'method') n.appendChild(el('em', null, '這是測試方法的結論，不是觀眾特性'));
    b.appendChild(n);
    b.appendChild(el('div', 'o-e num', '支持 ' + r.support_n + '　反例 ' + (r.counter_n || 0)));
    b.addEventListener('click', function () { go('/map/' + encodeURIComponent(g) + '/' + r.rule_id); });
    sec2.appendChild(b);
  });
  if (rs.borrowed.length) {
    var bb = el('div', 'borrow');
    bb.innerHTML = '<b>只在其他節目測過：</b>' + rs.borrowed.map(function (r) {
      return esc(r.obsName) + '（' + esc(r.scope) + '）';
    }).join('、') + '。這些是值得借來測的想法，但還沒有在' + esc(g === CHANNEL ? '全站' : g) + '驗證過。';
    sec2.appendChild(bb);
  }
  pane.appendChild(sec2);

  /* ── 3. 依據 ─────────────────────────────────── */
  if (!rule) { closeSheet(); return; }
  var sec3 = el('div', 'rp-sec');
  sec3.appendChild(el('p', 'question', rule.obsQ));
  sec3.appendChild(el('p', 'statement', '原始敘述：' + rule.statement));

  var ev = el('div', 'evid');
  function e(cls, v, k) {
    var d = el('div', cls);
    d.appendChild(el('b', 'e-v num', v)); d.appendChild(el('span', 'e-k', k));
    ev.appendChild(d);
  }
  e('sup', rule.support_n, '支持');
  e('cnt', rule.counter_n || 0, '反例');
  e('', rule.support_ref_n || 0, '可參考');
  if (rule.mean_gap_support !== '' && rule.mean_gap_support != null) {
    e('', (num(rule.mean_gap_support) * 100).toFixed(1), '平均落差 pp');
  }
  sec3.appendChild(ev);

  var sc = DATA.meta.scope || {};
  var basis = el('p', 'basis');
  basis.innerHTML = '目前把握度：<b>' + esc(rule.confidence_label) + '</b>　｜　適用範圍：' + esc(rule.scope) + '<br>' +
    '依 ' + (sc.labelled || 0) + ' 筆已標註測試（上架 ' + (sc.labelled_range || [])[0] + '–' + (sc.labelled_range || [])[1] +
    '，' + ((sc.rules_updated || [])[0] || '') + ' 歸納），其中 ' + (sc.traited || 0) + ' 筆帶規則標記。' +
    (num(rule.support_confounded_n) > 0 ? '支持案例中有 ' + rule.support_confounded_n + ' 筆「變因太多」，不計入平均落差。' : '') +
    '<br>下一步要測什麼：' + esc(rule.next_test || '—');
  sec3.appendChild(basis);

  if (!appliesTo(rule, g)) {
    var w = el('div', 'borrow');
    w.innerHTML = '<b>這條觀察沒有在' + esc(g) + '測過。</b>下面的案例來自 ' + esc(rule.scope) + '，是值得借來測的想法，不是這個節目的結論。';
    sec3.appendChild(w);
  }

  var cs = DATA.rule_cases.filter(function (c) { return c.rule_id === rule.rule_id; });
  cs.sort(function (a, b) {
    if ((a.group === g) !== (b.group === g)) return a.group === g ? -1 : 1;
    if (a.polarity !== b.polarity) return a.polarity === 'counter' ? -1 : 1;
    return Math.abs(num(b.diff) || 0) - Math.abs(num(a.diff) || 0);
  });
  var list = el('div', 'eplist');
  if (!cs.length) list.appendChild(el('p', 'empty', '這條觀察還沒有標註到任何一筆測試。'));
  cs.forEach(function (c) {
    var b = el('button', 'epitem'); b.type = 'button';
    var n = el('div', 'ep-n', (c.group || '') + ' ' + (c.ep || '（單篇）'));
    n.appendChild(el('i', null, (c.polarity === 'counter' ? '反例' : '支持') + '　' + (c.ref_level || '') +
      '　' + (c.test_scope || '') + (c.group !== g && g !== CHANNEL ? '　來自 ' + c.group : '')));
    b.appendChild(n);
    var d = el('div', 'ep-d num');
    d.appendChild(el('b', null, pp(Math.abs(num(c.diff) || 0), 1) + ' pp'));
    b.appendChild(d);
    b.addEventListener('click', function () {
      go('/case/' + encodeURIComponent(c.video_id) + '?from=' +
        encodeURIComponent('/map/' + g + '/' + rule.rule_id));
    });
    list.appendChild(b);
  });
  sec3.appendChild(list);
  openSheet(g, rule, sec3);
}

/* 依據彈窗：從下往上展開。接在卡片底下的話，點一條觀察
   要再往下捲很遠才看得到資料有變。 */
var SHEET_ON = false;
function openSheet(g, rule, body) {
  var w = $('#sheetWrap');
  $('#sheetTitle').textContent = rule.obsName;
  $('#sheetKicker').textContent = appliesTo(rule, g)
    ? '依據　' + showName(g)
    : '依據　只在 ' + rule.scope + ' 測過';
  var host = clear($('#sheetBody'));
  host.appendChild(body);
  host.scrollTop = 0;
  w.hidden = false;
  document.body.classList.add('sheet-open');
  /* 下一個 frame 才加 open，不然 transform 的起始值還沒被計算，動畫不會跑 */
  if (!SHEET_ON) requestAnimationFrame(function () { w.classList.add('open'); });
  SHEET_ON = true;
}
function closeSheet() {
  if (!SHEET_ON) return;
  var w = $('#sheetWrap');
  w.classList.remove('open');
  document.body.classList.remove('sheet-open');
  SHEET_ON = false;
  setTimeout(function () { if (!SHEET_ON) w.hidden = true; }, 340);
}
/* 關掉彈窗 = 回到沒選觀察的網址。網址永遠是唯一的狀態來源。 */
function dismissSheet() {
  var r = parseHash();
  go('/map/' + encodeURIComponent(r.seg[1] || CHANNEL));
}
function bindSheet() {
  $('#sheetX').addEventListener('click', dismissSheet);
  $('#sheetBack').addEventListener('click', dismissSheet);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && SHEET_ON) dismissSheet();
  });
}

/* 手機用的清單入口 */
function renderObsList(g, ruleId) {
  var host = clear($('#obsList'));
  var rs = rulesFor(g);
  rs.mine.concat(rs.borrowed).forEach(function (r) {
    var b = el('button', 'obsrow' + (r.rule_id === ruleId ? ' on' : ''));
    b.type = 'button';
    var n = el('div', 'o-n', r.obsName);
    n.appendChild(el('em', null, appliesTo(r, g) ? r.scope : '只在 ' + r.scope + ' 測過'));
    b.appendChild(n);
    b.appendChild(el('div', 'o-e num', '支持 ' + r.support_n + '　反例 ' + (r.counter_n || 0)));
    b.addEventListener('click', function () { go('/map/' + encodeURIComponent(g) + '/' + r.rule_id); });
    host.appendChild(b);
  });
}

/* ---------------------------------------------------------------- 測試案例 */
function abRows() { return DATA.videos.filter(function (v) { return v.has_ab; }); }
function buildCaseFilters() {
  var a = abRows();
  function fill(sel, vals) {
    vals.forEach(function (v) { var o = el('option', null, v); o.value = v; $(sel).appendChild(o); });
  }
  fill('#fGroup', uniq(a.map(function (v) { return v.group; })));
  fill('#fVerdict', uniq(a.map(function (v) { return v.verdict; })));
  fill('#fRef', uniq(a.map(function (v) { return v.ref_level; })));
  fill('#fScope', uniq(a.map(function (v) { return v.test_scope; })));
  ['#fQ', '#fGroup', '#fVerdict', '#fRef', '#fScope', '#fClean'].forEach(function (s) {
    $(s).addEventListener('input', pushCaseQuery);
    $(s).addEventListener('change', pushCaseQuery);
  });
  $('#fReset').addEventListener('click', function () {
    $('#fQ').value = ''; ['#fGroup', '#fVerdict', '#fRef', '#fScope'].forEach(function (s) { $(s).value = ''; });
    $('#fClean').checked = false; pushCaseQuery();
  });
  var sc = DATA.meta.scope || {};
  $('#caseDenom').textContent = '共 ' + (sc.ab_total || 0) + ' 筆有 B 版，' + (sc.ab_with_result || 0) +
    ' 筆已回填觀看時間占比，' + (sc.unlabelled || 0) + ' 筆尚未標註主軸與規則。「差距」為正代表 A 版占比較高。';
}
function pushCaseQuery() {
  var p = new URLSearchParams();
  if ($('#fQ').value.trim()) p.set('q', $('#fQ').value.trim());
  ['group:#fGroup', 'verdict:#fVerdict', 'ref:#fRef', 'scope:#fScope'].forEach(function (pair) {
    var kv = pair.split(':');
    if ($(kv[1]).value) p.set(kv[0], $(kv[1]).value);
  });
  if ($('#fClean').checked) p.set('clean', '1');
  var qs = p.toString();
  go('/cases' + (qs ? '?' + qs : ''));
}
function applyCaseQuery(q) {
  $('#fQ').value = q.get('q') || '';
  $('#fGroup').value = q.get('group') || '';
  $('#fVerdict').value = q.get('verdict') || '';
  $('#fRef').value = q.get('ref') || '';
  $('#fScope').value = q.get('scope') || '';
  $('#fClean').checked = q.get('clean') === '1';
  drawCases();
}
function drawCases() {
  var q = $('#fQ').value.trim().toLowerCase();
  var rows = abRows().filter(function (v) {
    if ($('#fGroup').value && v.group !== $('#fGroup').value) return false;
    if ($('#fVerdict').value && v.verdict !== $('#fVerdict').value) return false;
    if ($('#fRef').value && v.ref_level !== $('#fRef').value) return false;
    if ($('#fScope').value && v.test_scope !== $('#fScope').value) return false;
    if ($('#fClean').checked && String(v.confound_check).indexOf('變因太多') >= 0) return false;
    if (q && [v.title_a, v.title_b, v.thumb_a, v.thumb_b, v.ep].join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  rows.sort(function (a, b) { return String(b.publish_date).localeCompare(String(a.publish_date)); });
  $('#caseCount').textContent = '顯示 ' + rows.length + ' / ' + abRows().length + ' 筆';
  var host = clear($('#caseList'));
  if (!rows.length) { host.appendChild(el('p', 'empty', '沒有符合的測試。')); return; }
  var from = '/cases' + (location.hash.indexOf('?') >= 0 ? location.hash.slice(location.hash.indexOf('?')) : '');
  rows.forEach(function (v) {
    var b = el('button', 'caserow'); b.type = 'button';
    var ep = el('div', 'c-ep', (v.group || '') + ' ' + (v.ep || '（單篇）'));
    ep.appendChild(el('i', null, v.publish_date));
    b.appendChild(ep);
    var ab = el('div', 'c-ab');
    ab.appendChild(el('div', null, 'A　' + (v.thumb_a || v.title_a || '—')));
    ab.appendChild(el('s', null, 'B　' + (v.thumb_b || v.title_b || '—')));
    b.appendChild(ab);
    var r = el('div', 'c-r num');
    r.appendChild(el('b', null, v.has_result ? pp(v.diff, 1) + ' pp' : '尚無結果'));
    var cls = String(v.verdict).indexOf('勝出') >= 0 ? 'win' : String(v.verdict).indexOf('差不多') >= 0 ? 'tie' : 'low';
    r.appendChild(el('span', 'vd ' + cls, (v.verdict || '未判定') + '　' + (v.ref_level || '')));
    b.appendChild(r);
    b.addEventListener('click', function () {
      go('/case/' + encodeURIComponent(v.video_id) + '?from=' + encodeURIComponent(from));
    });
    host.appendChild(b);
  });
}

/* ---------------------------------------------------------------- 案例詳情 */
function thumbNode(text, flag) {
  var t = el('div', 'thumb');
  if (text) t.appendChild(el('div', 't-txt', text));
  else t.appendChild(el('div', 't-none', '（沒有留存縮圖文案）'));
  if (flag) t.appendChild(el('div', 't-flag', flag));
  return t;
}
function showCaseDetail(vid, from) {
  $('#caseBrowser').style.display = 'none';
  var host = $('#caseDetail');
  host.style.display = '';
  clear(host);
  var v = DATA.videos.filter(function (x) { return x.video_id === vid; })[0];
  if (!v) { host.appendChild(el('p', 'empty', '找不到這筆測試。')); return; }

  var back = el('button', 'backlink', '← 返回');
  back.type = 'button';
  back.addEventListener('click', function () { if (from) go(from); else history.back(); });
  host.appendChild(back);

  var scope = String(v.test_scope || '');
  var sameTitle = scope === '只測縮圖' || !String(v.title_b || '').trim();
  var sameThumb = scope === '只測標題' || !String(v.thumb_b || '').trim();

  var head = el('div', 'detailhead');
  head.appendChild(el('h2', null, (v.group || '') + ' ' + (v.ep || '（單篇）')));
  var dt = el('p', 'dh-t', null);
  dt.textContent = v.title_a || '';
  head.appendChild(dt);
  head.appendChild(el('p', 'dh-m', [v.publish_date, scope, v.ref_level, v.confound_check].filter(Boolean).join('　·　')));
  host.appendChild(head);

  var d = num(v.diff), decided = String(v.verdict).indexOf('勝出') >= 0;
  var grid = el('div', 'vsgrid');
  [['A', v.thumb_a, v.title_a, v.a_share, decided && d > 0],
   ['B', sameThumb ? v.thumb_a : v.thumb_b, sameTitle ? v.title_a : v.title_b, v.b_share, decided && d < 0]
  ].forEach(function (x, i) {
    var card = el('div', 'vcard' + (x[4] ? ' won' : ''));
    var h = el('div', 'vcard-h');
    h.appendChild(el('span', 'v-l', x[0] + ' 版'));
    h.appendChild(el('span', 'v-s num', x[3] === '' || x[3] == null ? '—' : pct(x[3], 1)));
    card.appendChild(h);
    var isSameThumbSide = i === 1 && sameThumb;
    card.appendChild(thumbNode(x[1], isSameThumbSide ? '兩版縮圖文案相同' : '僅留存縮圖文案'));
    var m = el('div', 'vmeta');
    m.appendChild(el('p', 'vm-k', '上架標題'));
    m.appendChild(el('p', 'vm-v' + (i === 1 && sameTitle ? ' same' : ''),
      (x[2] || '—') + (i === 1 && sameTitle ? '　（兩版標題相同）' : '')));
    m.appendChild(el('p', 'vm-k', '縮圖文案'));
    m.appendChild(el('p', 'vm-v' + (isSameThumbSide ? ' same' : ''), x[1] || '—'));
    card.appendChild(m);
    grid.appendChild(card);
  });
  host.appendChild(grid);

  var facts = el('div', 'factgrid');
  function f(k, val) {
    var n = el('div', 'fact');
    n.appendChild(el('p', 'f-k', k)); n.appendChild(el('p', 'f-v num', val));
    facts.appendChild(n);
  }
  f('判定', v.verdict || '未判定');
  f('差距（A−B）', v.has_result ? pp(v.diff, 1) + ' pp' : '—');
  f('參考等級', v.ref_level || '—');
  f('觀看次數', num(v.views) == null ? '—' : Number(v.views).toLocaleString());
  f('整支影片 CTR', v.ctr === '' || v.ctr == null ? '—' : pct(v.ctr, 2));
  f('主要年齡層', v.top_age || '—');
  f('女性比例', pct(v.female_pct, 1));
  f('對應規則', traitsLabel(v.traits));
  host.appendChild(facts);

  var notes = [];
  notes.push('A/B 的百分比是 YouTube「測試與比較」的<b>觀看時間占比</b>，不是點擊率；' +
    '「整支影片 CTR」是這支片的整體數字，不分版本。');
  if (scope === '縮圖＋標題') notes.push('<b>這次同時改了標題和縮圖</b>（' +
    (v.same_direction === '是' ? '兩邊改的是同一件事' : '標題和縮圖各改各的') + '），勝負不能只歸功於其中一項。');
  if (String(v.confound_check).indexOf('變因太多') >= 0) notes.push('<b>變因太多：</b>' + esc(v.confound_note));
  else if (v.confound_note) notes.push(esc(v.confound_note));
  if (v.hypothesis) notes.push('當時的判讀：' + esc(v.hypothesis));
  if (v.next_decision) notes.push('下一步決策：' + esc(v.next_decision));
  if (!String(v.traits || '').trim()) notes.push('這筆<b>還沒標對應特性</b>，所以沒有進入任何一條規則的支持／反例計算。');
  var nb = el('div', 'notebox');
  nb.innerHTML = notes.join('<br><br>');
  host.appendChild(nb);

  var act = el('div', 'detailact');
  var toCmp = el('button', 'primary', '帶進提案比較');
  toCmp.type = 'button';
  toCmp.addEventListener('click', function () { go('/compare?seed=' + encodeURIComponent(v.video_id)); });
  act.appendChild(toCmp);
  var ytb = el('a', 'linkbtn', '在 YouTube 開啟 ↗');
  ytb.href = yt(v.video_id); ytb.target = '_blank'; ytb.rel = 'noopener';
  act.appendChild(ytb);
  host.appendChild(act);
}

/* ---------------------------------------------------------------- 草稿 */
var DRAFT = { group: '', ep: '', titleA: '', textA: '', imgA: '', titleB: '', textB: '', imgB: '' };
var DKEY = 'tdw-draft';
function saveDraft() { store(DKEY, JSON.stringify(DRAFT)); }
function loadDraft() {
  try { var j = JSON.parse(store(DKEY) || '{}'); for (var k in DRAFT) if (j[k]) DRAFT[k] = j[k]; } catch (e) { }
}
/* 圖片先縮到 640×360 的 JPEG 再存，不縮會撞到 localStorage 容量上限 */
function shrink(file, cb) {
  var fr = new FileReader();
  fr.onload = function () {
    var im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas');
      c.width = 640; c.height = 360;
      var x = c.getContext('2d');
      var r = Math.max(640 / im.width, 360 / im.height);
      var w = im.width * r, h = im.height * r;
      x.drawImage(im, (640 - w) / 2, (360 - h) / 2, w, h);
      try { cb(c.toDataURL('image/jpeg', 0.78)); } catch (e) { cb(''); }
    };
    im.onerror = function () { cb(''); };
    im.src = fr.result;
  };
  fr.readAsDataURL(file);
}

function buildCompare() {
  var sel = $('#cGroup');
  groups().forEach(function (g) { var o = el('option', null, g); o.value = g; sel.appendChild(o); });
  loadDraft();
  var grid = clear($('#cmpGrid'));
  ['A', 'B'].forEach(function (side) {
    var col = el('div', 'cmpcol');
    col.appendChild(el('p', 'cc-h', side + ' 版'));
    var drop = el('div', 'drop');
    var img = el('img'); img.alt = ''; img.style.display = 'none';
    var txt = el('div', 'd-txt');
    var hint = el('div', 'd-hint', '點一下上傳縮圖');
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    drop.appendChild(img); drop.appendChild(txt); drop.appendChild(hint); drop.appendChild(inp);
    drop.addEventListener('click', function () { inp.click(); });
    inp.addEventListener('change', function () {
      if (!inp.files || !inp.files[0]) return;
      shrink(inp.files[0], function (durl) {
        DRAFT['img' + side] = durl; saveDraft(); paint();
      });
    });
    col.appendChild(drop);

    var bar = el('div', 'dropbar');
    var rm = el('button', 'linkbtn', '移除圖片'); rm.type = 'button';
    rm.addEventListener('click', function () { DRAFT['img' + side] = ''; saveDraft(); paint(); });
    bar.appendChild(el('span', null, '只在你的瀏覽器裡，不會上傳'));
    bar.appendChild(rm);
    col.appendChild(bar);

    col.appendChild(el('label', null, '上架標題'));
    var ta1 = document.createElement('textarea'); ta1.rows = 2; ta1.id = 'cTitle' + side;
    col.appendChild(ta1);
    col.appendChild(el('label', null, '縮圖文案'));
    var ta2 = document.createElement('textarea'); ta2.rows = 2; ta2.id = 'cText' + side;
    col.appendChild(ta2);

    ta1.addEventListener('input', function () { DRAFT['title' + side] = ta1.value; saveDraft(); });
    ta2.addEventListener('input', function () { DRAFT['text' + side] = ta2.value; saveDraft(); paint(); });

    col._img = img; col._txt = txt; col._hint = hint; col._side = side;
    grid.appendChild(col);
  });

  function paint() {
    $$('.cmpcol', $('#cmpGrid')).forEach(function (col) {
      var s = col._side;
      $('#cTitle' + s).value = DRAFT['title' + s] || '';
      $('#cText' + s).value = DRAFT['text' + s] || '';
      col._txt.textContent = DRAFT['text' + s] || '';
      if (DRAFT['img' + s]) { col._img.src = DRAFT['img' + s]; col._img.style.display = ''; col._hint.style.display = 'none'; }
      else { col._img.removeAttribute('src'); col._img.style.display = 'none'; col._hint.style.display = DRAFT['text' + s] ? 'none' : ''; }
    });
    $('#cGroup').value = DRAFT.group || groups()[0];
    $('#cEp').value = DRAFT.ep || '';
  }
  window._cmpPaint = paint;

  $('#cGroup').addEventListener('change', function () { DRAFT.group = $('#cGroup').value; saveDraft(); });
  $('#cEp').addEventListener('input', function () { DRAFT.ep = $('#cEp').value; saveDraft(); });
  $('#cRun').addEventListener('click', runCompare);
  $('#cClear').addEventListener('click', function () {
    for (var k in DRAFT) DRAFT[k] = '';
    del(DKEY); paint(); clear($('#cmpOut'));
  });
  paint();
}
function seedCompare(vid) {
  var v = DATA.videos.filter(function (x) { return x.video_id === vid; })[0];
  if (!v) return;
  DRAFT.group = v.group || '';
  DRAFT.ep = v.ep || '';
  DRAFT.titleA = v.title_a || ''; DRAFT.textA = v.thumb_a || '';
  DRAFT.titleB = (String(v.title_b || '').trim() || v.title_a || '');
  DRAFT.textB = (String(v.thumb_b || '').trim() || v.thumb_a || '');
  DRAFT.imgA = ''; DRAFT.imgB = '';
  saveDraft();
  if (window._cmpPaint) window._cmpPaint();
  runCompare();
}

/* ---------------------------------------------------------------- 偵測器 */
var DET = [
  { id: 'T01', mode: 'contrast', favour: '保留懸念',
    good: ['？', '?', '嗎', '為什麼', '為何', '怎麼', '哪一', '是不是', '會不會', '要不要', '還能', '還值得', '該不該', '竟', '居然'],
    bad: ['結果', '竟倒賠', '存到', '賺了', '只差', '原來是', '答案是', '真相是'] },
  { id: 'T02', mode: 'oneside', favour: '不點名族群', flagName: '點名了特定族群',
    bad: ['家長', '爸媽', '父母', '媽媽', '早療', '中年', '熟齡', '銀髮', '退休族', '上班族', '更年期',
      '女性', '婦女', '職場女', '男性', '單身', '已婚', '新手', '孩子', '小孩', '學生'],
    badRe: [/\d{2}\s*[歲+＋]/, /\d{2}\s*[-–~]\s*\d{2}\s*歲/, /\d{2}\s*後/] },
  { id: 'T03', mode: 'contrast', favour: '可對照自己的具體條件',
    goodRe: [/你.{0,6}\d/, /\d{2}\s*[歲+＋].{0,8}你/], good: ['你的', '你現在', '你也', '自己'],
    bad: ['年薪', '億', '百萬年薪', '千萬身價'], badRe: [/\d+\s*萬(?!.*你)/] },
  { id: 'T04', mode: 'contrast', favour: '連結到觀眾自身風險／行動', groups: ['防詐'],
    good: ['你會不會', '怎麼避', '如何防', '別再', '小心', '自保', '檢查', '該怎麼辦', '遇到'],
    bad: ['內幕', '揭露', '驚爆', '獨家', '慘賠', '嗆聲', '續集'] },
  { id: 'T05', mode: 'contrast', favour: '具體可辨識的手法或病徵', groups: ['防詐'],
    good: ['代收', '假投資', '釣魚', '車手', '簡訊', '人頭帳戶', '一頁式', '客服', '解除分期', '股票群組'],
    bad: ['鬼門關', '黑暗', '深淵', '地獄', '惡夢', '崩潰', '恐怖'] },
  { id: 'T06', mode: 'contrast', favour: '極端虧損或挑戰主流', groups: ['理財', '人生'],
    good: ['賠', '虧', '歸零', '失敗', '跌', '慘', '收掉', '落空', '真的嗎', '不一定', '別只', '就是'],
    bad: ['賺', '存到', '翻倍', '財富自由', '千萬資產', '致富', '成功'] },
  { id: 'T07', mode: 'contrast', favour: '低門檻自我辨識／測驗', groups: ['學姊'],
    good: ['你是', '哪一種', '測驗', '測測', '命定', '類型', '幾分', '屬於'],
    bad: ['焦慮', '害怕', '不敢', '沒性趣', '沒救', '失敗', '問題出在'] },
  { id: 'T08', mode: 'similar', favour: '差異太小，預期測不出結果' },
  { id: 'T09', mode: 'contrast', favour: '強烈情緒衝突句', groups: ['球球'],
    good: ['恨', '傷害', '再也', '對不起', '只要你', '不要了', '回來'],
    bad: ['還是', '或是', '二選一', '要不要'] },
  { id: 'T10', mode: 'oneside', favour: '用當事人經歷或直述', flagName: '對觀眾直接質問',
    bad: ['你敢', '你想', '你就上鉤', '你還在', '你以為', '你確定', '你是不是也'] }
];
function sideText(t, th) { return [t || '', th || ''].join(' ｜ '); }
function hits(text, det, which) {
  var f = [];
  (det[which] || []).forEach(function (k) { if (text.indexOf(k) >= 0) f.push(k); });
  (det[which + 'Re'] || []).forEach(function (re) { var m = text.match(re); if (m) f.push(m[0]); });
  return f;
}
function similarity(a, b) {
  var A = a.replace(/[\s，。！？!?、,.:：；;「」『』（）()~～－\-＋+｜]/g, '');
  var B = b.replace(/[\s，。！？!?、,.:：；;「」『』（）()~～－\-＋+｜]/g, '');
  if (!A.length && !B.length) return 1;
  var sa = {}, hit = 0;
  for (var i = 0; i < A.length - 1; i++) sa[A.substr(i, 2)] = (sa[A.substr(i, 2)] || 0) + 1;
  var tot = Math.max(1, B.length - 1);
  for (var j = 0; j < B.length - 1; j++) { var g = B.substr(j, 2); if (sa[g]) { sa[g]--; hit++; } }
  return hit / tot;
}
function ruleById(id) { return DATA.rules.filter(function (r) { return r.rule_id === id; })[0] || null; }

function detect(g, A, B) {
  var results = [];
  DET.forEach(function (det) {
    var rule = ruleById(det.id);
    if (!rule) return;
    var inScope = !det.groups || det.groups.indexOf(g) >= 0;
    var r = { det: det, rule: rule, inScope: inScope, side: null, why: [] };
    if (det.mode === 'similar') {
      var sim = similarity(A, B);
      if (sim >= 0.8) { r.side = 'tie'; r.why.push('兩版重疊度約 ' + Math.round(sim * 100) + '%'); results.push(r); }
      return;
    }
    if (det.mode === 'oneside') {
      var ba = hits(A, det, 'bad'), bb = hits(B, det, 'bad');
      if (!ba.length && !bb.length) return;
      if (ba.length && !bb.length) { r.side = 'B'; r.why.push('A 命中「' + det.flagName + '」：' + ba.join('、')); }
      else if (bb.length && !ba.length) { r.side = 'A'; r.why.push('B 命中「' + det.flagName + '」：' + bb.join('、')); }
      else { r.side = 'both'; r.why.push('兩版都命中「' + det.flagName + '」：A ' + ba.join('、') + '／B ' + bb.join('、')); }
      results.push(r); return;
    }
    var ga = hits(A, det, 'good'), gb = hits(B, det, 'good');
    var xa = hits(A, det, 'bad'), xb = hits(B, det, 'bad');
    if (ga.length && !gb.length && (xb.length || !xa.length)) {
      r.side = 'A'; r.why.push('A 有「' + det.favour + '」訊號：' + ga.join('、'));
      if (xb.length) r.why.push('B 偏向另一側：' + xb.join('、'));
    } else if (gb.length && !ga.length && (xa.length || !xb.length)) {
      r.side = 'B'; r.why.push('B 有「' + det.favour + '」訊號：' + gb.join('、'));
      if (xa.length) r.why.push('A 偏向另一側：' + xa.join('、'));
    } else if (ga.length && gb.length) {
      r.side = 'both'; r.why.push('兩版都有「' + det.favour + '」訊號：A ' + ga.join('、') + '／B ' + gb.join('、'));
    } else return;
    results.push(r);
  });
  return results;
}

/* 用同一個 detect() 回頭跑歷史測試，所以這個數字沒辦法作弊 */
function backtest() {
  var agree = 0, dis = 0, noLead = 0, n = 0;
  DATA.videos.forEach(function (v) {
    if (!v.has_result || String(v.verdict).indexOf('勝出') < 0) return;
    var bT = v.title_a && v.title_b, bU = v.thumb_a && v.thumb_b;
    var A = sideText(bT ? v.title_a : '', bU ? v.thumb_a : '');
    var B = sideText(bT ? v.title_b : '', bU ? v.thumb_b : '');
    if (!A.replace(/[｜\s]/g, '') || !B.replace(/[｜\s]/g, '')) return;
    n++;
    var rs = detect(v.group, A, B), sa = 0, sb = 0;
    rs.forEach(function (r) {
      if (!r.inScope || r.side === 'both' || r.side === 'tie') return;
      var w = Math.max(0, (num(r.rule.support_ref_n) || 0) - (num(r.rule.counter_n) || 0));
      if (r.side === 'A') sa += w; else sb += w;
    });
    var lead = sa > sb ? 'A' : sb > sa ? 'B' : null;
    var real = num(v.diff) > 0 ? 'A' : 'B';
    if (!lead) noLead++; else if (lead === real) agree++; else dis++;
  });
  return { n: n, picked: agree + dis, agree: agree, dis: dis, noLead: noLead };
}

/* ---------------------------------------------------------------- 提案比較結果 */
function runCompare() {
  var g = DRAFT.group || $('#cGroup').value;
  var A = sideText(DRAFT.titleA, DRAFT.textA).trim();
  var B = sideText(DRAFT.titleB, DRAFT.textB).trim();
  var out = clear($('#cmpOut'));
  if (!A.replace(/[｜\s]/g, '') || !B.replace(/[｜\s]/g, '')) {
    out.appendChild(el('p', 'empty', 'A 版和 B 版都要填上架標題或縮圖文案，才能比對。'));
    return;
  }
  var rs = detect(g, A, B);

  /* ① 這兩版主要差在哪裡 */
  var b1 = el('div', 'ansblock');
  b1.appendChild(el('h3', null, '這兩版主要差在哪裡'));
  if (!rs.length) {
    b1.appendChild(el('p', 'empty', '這兩版沒有命中任何一條已建立的觀察。可能是題材太新，也可能差在規則庫還沒涵蓋的地方——這種測試做完很值得回來補一條規則。'));
  }
  rs.forEach(function (r) {
    var row = el('div', 'diffrow');
    var lbl = r.side === 'tie' ? '預期差不多' : r.side === 'both' ? '兩版皆有' : r.side + ' 版較符合';
    var sd = el('div', 'd-side ' + (r.side === 'A' || r.side === 'B' ? r.side : ''), lbl);
    row.appendChild(sd);
    var body = el('div', 'd-body');
    var t = el('div', 'd-t', r.rule.obsName + '：' + r.det.favour);
    if (!r.inScope) {
      var f = el('span', 'scopeflag', '　（' + r.rule.scope + ' 才測過，不列入這次建議）');
      t.appendChild(f);
    }
    body.appendChild(t);
    var w = el('div', 'd-w');
    w.innerHTML = r.why.map(function (s) {
      return esc(s).replace(/：(.+)$/, '：<code>' + '$1' + '</code>');
    }).join('；');
    body.appendChild(w);
    row.appendChild(body);
    b1.appendChild(row);
  });
  out.appendChild(b1);

  /* ② 哪些歷史案例值得參考 */
  var b2 = el('div', 'ansblock');
  b2.appendChild(el('h3', null, '哪些歷史案例值得參考'));
  var ids = {};
  rs.forEach(function (r) { ids[r.rule.rule_id] = 1; });
  var cases = DATA.rule_cases.filter(function (c) { return ids[c.rule_id]; });
  cases.sort(function (a, b) {
    if ((a.group === g) !== (b.group === g)) return a.group === g ? -1 : 1;
    if (a.polarity !== b.polarity) return a.polarity === 'counter' ? -1 : 1;
    return Math.abs(num(b.diff) || 0) - Math.abs(num(a.diff) || 0);
  });
  if (!cases.length) b2.appendChild(el('p', 'empty', '命中的觀察還沒有標註到任何測試。'));
  /* 一支影片可能同時支持好幾條規則，合併成一列，不然看起來像資料重複 */
  var byVid = [], seen = {};
  cases.forEach(function (c) {
    if (seen[c.video_id]) { seen[c.video_id].tags.push(c); return; }
    var e = { c: c, tags: [c] }; seen[c.video_id] = e; byVid.push(e);
  });
  var list = el('div', 'eplist');
  byVid.slice(0, 14).forEach(function (entry) {
    var c = entry.c;
    var btn = el('button', 'epitem'); btn.type = 'button';
    var names = entry.tags.map(function (t) {
      var r = ruleById(t.rule_id) || {};
      return (r.obsName || t.rule_id) + '（' + (t.polarity === 'counter' ? '反例' : '支持') + '）';
    }).join('、');
    var n = el('div', 'ep-n', (c.group || '') + ' ' + (c.ep || '（單篇）'));
    n.appendChild(el('i', null, names + '　' + (c.test_scope || '') +
      (String(c.confound_check).indexOf('變因太多') >= 0 ? '　變因太多' : '') +
      (c.group !== g ? '　← 來自 ' + c.group + '，不是本節目' : '')));
    btn.appendChild(n);
    var dd = el('div', 'ep-d num');
    dd.appendChild(el('b', null, pp(Math.abs(num(c.diff) || 0), 1) + ' pp'));
    btn.appendChild(dd);
    btn.addEventListener('click', function () {
      go('/case/' + encodeURIComponent(c.video_id) + '?from=' + encodeURIComponent('/compare'));
    });
    list.appendChild(btn);
  });
  b2.appendChild(list);
  var bt = backtest();
  var note = el('p', 'basis');
  note.innerHTML = '<b>歷史回測：</b>' + bt.n + ' 次已有勝負的舊測試中，工具選邊 ' + bt.picked +
    ' 次，其中猜對 ' + bt.agree + ' 次，另有 ' + bt.noLead + ' 次未選邊。' +
    '這些規則是從同一批測試歸納的，關鍵字也是看著這批標題挑的，所以這是樣本內的上限，不是對新提案的準度。' +
    '新提案這裡只列相似案例與理由，<b>不給勝率估計</b>；等累積足夠的事前預測並驗證後再加。';
  b2.appendChild(note);
  out.appendChild(b2);

  /* ③ 這次要留下什麼預測 */
  var b3 = el('div', 'ansblock');
  b3.appendChild(el('h3', null, '這次要留下什麼預測'));
  var box = el('div', 'predbox');
  box.appendChild(el('h4', null, '上架前登記'));
  var p = el('p');
  p.innerHTML = '只有「在知道結果之前寫下來」的預測，之後才算得出真正的命中率。' +
    '有試算表編輯權限的人，把下面這一列貼到 <code>web_predictions</code> 分頁最底下；上架後回填 ' +
    '<code>actual_verdict</code>、<code>actual_diff</code>、<code>hit</code>。' +
    '沒有權限的訪客，草稿留在自己的瀏覽器就好。';
  box.appendChild(p);
  var ta = document.createElement('textarea');
  ta.rows = 3;
  var today = new Date().toISOString().slice(0, 10);
  var hitIds = rs.filter(function (r) { return r.inScope && (r.side === 'A' || r.side === 'B'); })
    .map(function (r) { return r.det.id + '→' + r.side; }).join(' ');
  function q(s) { return '"' + String(s == null ? '' : s).replace(/"/g, '""') + '"'; }
  ta.value = [today, g, DRAFT.ep, '', DRAFT.titleA, DRAFT.textA, DRAFT.titleB, DRAFT.textB,
    hitIds, '', '', '', '', '', '', ''].map(q).join(',');
  box.appendChild(ta);
  var act = el('div', 'pb-act');
  var cp = el('button', 'linkbtn', '複製這一列'); cp.type = 'button';
  var ok = el('span', 'ok', '');
  cp.addEventListener('click', function () {
    ta.select();
    try { document.execCommand('copy'); ok.textContent = '已複製'; } catch (e) { ok.textContent = '請手動複製'; }
    setTimeout(function () { ok.textContent = ''; }, 2200);
  });
  act.appendChild(cp);
  var open = el('a', 'linkbtn', '開啟 web_predictions ↗');
  open.href = 'https://docs.google.com/spreadsheets/d/' + CFG.sheetId + '/edit';
  open.target = '_blank'; open.rel = 'noopener';
  act.appendChild(open);
  act.appendChild(ok);
  box.appendChild(act);
  box.appendChild(el('p', 'basis', '「預測勝出」欄請自己填 A 或 B——工具只告訴你命中哪幾條觀察，判斷是你的。'));
  b3.appendChild(box);
  out.appendChild(b3);
}

/* ---------------------------------------------------------------- go */
boot();
