/* =========================================================
   自己申告 試用版 共通処理（ふれあいしおどめ保育園）
   職員用 index.html と 事務・園長用 encho.html の両方で使う
   ========================================================= */
const JK = {
  // ↓ GASをデプロイしたら、そのURL（/exec で終わる）を '' の中に貼る。
  //   空のままだと「お試しモード」（この端末のブラウザの中だけに保存）で動く。
  GAS_URL: 'https://script.google.com/macros/s/AKfycbxDo2C4wiZKgDlwemLO_9CynXuSI05PwWNg8UuYTsmwUuppUvgGSFnvtqDRlds9mj4N/exec',
  TOKEN: 'fureai_jiko_2026',          // GAS側の TOKEN と同じ文字にする
  GARDEN: 'fureai_shiodome',          // 園キー
  FACILITY_CODE: 'S09',               // 職員マスタの施設コード（ふれあいしおどめ保育園）
  SHIFT_URL: '../index.html',         // シフトデータを読む元（職員ダッシュボード本体）
  // 2026-10-27：シフトの読み込み元（'file'＝上の index.html の埋め込み／'gas'＝ログイン用GASから受け取る）
  //   切り替え日に職員ダッシュボード（../index.html）と一緒に 'gas' にする。?shiftsrc=gas で試せる
  SHIFT_SRC: 'file',
  LOGIN_GAS: 'https://script.google.com/macros/s/AKfycbwnTzHQ5XdHPPLdf9QnWJLA-Dc7oBIYzfr1MfFd-Uunyarw0QWc48WzzAme6hR1muBisg/exec',
  GARDEN_NAME: 'ふれあいしおどめ保育園',
  MIN_STEP: 15,                       // 分の刻み（1・5・10・15 など）
  PART_KINDS: ['出勤', '公休', '希望休', '有休', '特休', '欠勤'],   // 2026-11-10：パートにも欠勤を追加
  SEI_KINDS: ['出勤', '公休', '希望休', '有休', '特休', '欠勤'],
  SEI_EXTRAS: ['時間有休', '残業', '遅刻', '早退'],
  LOCAL_KEY: 'jiko_shinkoku_demo_v1',
  // 職員マスタ（2026/10/04 取込）の写し。GASが使えるときは、GASが職員マスタを直接読んだ内容を優先する。
  // 雇用区分「正規」→正規、「非正規・派遣」→パート、対象外（育休など）がTRUE→対象外
  // 正規職員のうち、駐車場が日割り対象の人（固定。事務の設定がなくても駐車場ボタンを出す）
  PARKING_FIXED: ['井波美由紀', '登坂恵美子'],
  // 2026-11-17：ふれあいしおどめ保育園の給食・駐車場の単価（固定）
  KYUSHOKU_YEN: 250,                  // 給食 1食
  PARKING_YEN: 150,                   // 駐車場 1日
  SHOTEI_MIN: 480,                    // 2026-12-15：正規の1日の所定時間（8時間）。短時間勤務の人は職員の設定で入れる
  MASTER_FALLBACK: {
    '青木真登香': 'パート', '阿部佳奈子': 'パート', '伊﨑千亜紀': 'パート', '稲浪菫花': 'パート', '井波美由紀': '正規',
    '岩﨑愛': '正規', '植村郁子': 'パート', '内山典子': 'パート', '遠藤咲': '正規', '大川原昌子': 'パート',
    '勝村絵里菜': '正規', '栗原美晴': 'パート', '霜田侑花': '正規', '下野結桂子': 'パート', '鈴木マユミ': 'パート',
    '背黒美波': '正規', '高橋歩実': '正規', '高橋佳子': '正規', '土居悦子': 'パート', '登坂恵美子': '正規',
    '中﨑杏奈': '対象外', '長妻理紗': 'パート', '成田麻里': '正規', '野村瑛美子': '対象外', '橋本奈千加': '正規',
    '町田美明': 'パート', '宮本聡美': '対象外', '谷田貝実加': 'パート', '山口由美': 'パート', '山本晴奈': 'パート',
    '渡邊裕里子': '正規'
  }
};
function nkey(name) { return String(name || '').replace(/[\s\u3000]/g, ''); }

/* ---------- 職員ごとの設定（事務の手入力 ＞ 職員マスタ ＞ 初期値） ---------- */
// G = groupLoad の結果、staff = シフトの職員、shift = loadShift の結果
function effSetting(name, G, staff, shift) {
  const man = (G && G.set && G.set[name]) || {};
  const mk = (G && G.master && G.master[nkey(name)]) || JK.MASTER_FALLBACK[nkey(name)] || '';
  const kubun = man.kubun || mk || 'パート';
  const kubunSrc = man.kubun ? '事務' : (mk ? '職員マスタ' : '初期値');
  const avg = staff && shift ? avgWorkMin(shift, staff, kubun) : 0;
  const yukyuMin = +man.yukyuMin > 0 ? +man.yukyuMin : avg;
  // 2026-11-17：時給・交通費単価（1日・往復）は事務が「職員の設定」で入れる（パートのみ）
  const wage = +man.wage > 0 ? +man.wage : 0, fare = +man.fare > 0 ? +man.fare : 0;
  // 2026-12-15：短時間勤務（正規のみ）。1日の所定時間は事務が「職員の設定」で入れる
  //   短時間勤務でない正規は8時間。短時間勤務で所定時間が未入力のときは8時間で計算し、要確認を出す
  const tanjikan = kubun === '正規' && (man.tanjikan === true || man.tanjikan === 'TRUE' || man.tanjikan === 'true');
  const shoteiSet = tanjikan && +man.shoteiMin > 0;
  const shoteiMin = shoteiSet ? +man.shoteiMin : JK.SHOTEI_MIN;
  return { kubun, kubunSrc, masterKubun: mk, wage, fare, parking: !!man.parking || JK.PARKING_FIXED.indexOf(nkey(name)) >= 0, parkingFixed: JK.PARKING_FIXED.indexOf(nkey(name)) >= 0, yukyuMin, yukyuSrc: +man.yukyuMin > 0 ? '事務' : '自動', avgMin: avg,
    tanjikan, shoteiMin, shoteiMissing: tanjikan && !shoteiSet };
}
// 2026-12-15：画面・Excelに出す区分の名前（正規の短時間勤務は「正規（短時間）」）
function kubunLabel(set) { return set.kubun === '正規' && set.tanjikan ? '正規（短時間）' : set.kubun; }
// 2026-11-18：その人の「ふだんの勤務時間」（有休・特休1日分の時間に使う）
//   その月度のシフトの出勤日（勤務・研修）の実働のうち、いちばん多い時間を使う（以前は平均だった）
//   例：7時間00分が16日・8時間00分が2日 → 7時間00分
//   同じ日数の時間が2つ以上あるときは、短いほうの時間にする
//   （関数名・avgMin の名前は、ほかの画面との互換のためそのまま）
function avgWorkMin(shift, staff, kubun) {
  const cnt = {};
  shift.dates.forEach((d) => { const sh = staff.shifts[d.iso]; if (sh && (sh.state === 'work' || sh.state === 'training')) { const p = planMin(sh.time, kubun); if (p > 0) cnt[p] = (cnt[p] || 0) + 1; } });
  let best = 0, bestN = 0;
  Object.keys(cnt).forEach((k) => { const m = +k, n = cnt[k]; if (n > bestN || (n === bestN && m < best)) { best = m; bestN = n; } });
  return best;
}

/* ---------- 時間の計算 ---------- */
// 休憩（ふれあいのルール、2026-11-11）
//   正規：短時間勤務・変形労働も含め、全員60分
//   パート：実働6時間未満→休憩なし／実働6時間以上〜8時間未満→45分／実働8時間以上→60分
//     拘束時間でいうと：6時間以下→なし、6時間超〜9時間未満→45分、9時間以上→60分
//     （例：8:30-17:00 拘束8時間30分→45分で実働7時間45分、8:00-17:00 拘束9時間→60分で実働8時間）
function breakMin(span, kubun) {
  if (kubun === '正規') return span > 60 ? 60 : 0;
  if (span >= 540) return 60;
  if (span > 360) return 45;
  return 0;
}
// "8:30-17:30" → 実働の分（kubun＝'正規'／'パート'／'対象外'。正規以外はパートのルール）
function planMin(time, kubun) {
  const m = /(\d{1,2}):(\d{2})\s*[-〜~～]\s*(\d{1,2}):(\d{2})/.exec(time || '');
  if (!m) return 0;
  const span = (+m[3] * 60 + +m[4]) - (+m[1] * 60 + +m[2]);
  if (span <= 0) return 0;
  return span - breakMin(span, kubun);
}
function fmtHM(min) {
  min = Math.round(min || 0);
  const sg = min < 0 ? '−' : '';
  const a = Math.abs(min);
  return sg + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0');
}
function fmtJP(min) {
  const a = Math.abs(Math.round(min || 0));
  return Math.floor(a / 60) + '時間' + String(a % 60).padStart(2, '0') + '分';
}
function toHours(min) { return Math.round((min || 0) / 60 * 100) / 100; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function todayIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function dowClass(dow) { return dow === '日' ? 'sun' : dow === '土' ? 'sat' : ''; }

/* ---------- シフトデータの読み込み（職員ダッシュボード本体の DATA を使う） ---------- */
/* 2026-10-27：シフトの読み込み元を決める（URL → 埋め込み元の職員ダッシュボード → 開いた元 → JK.SHIFT_SRC） */
function shiftSrc() {
  try { const q = new URLSearchParams(location.search).get('shiftsrc'); if (q === 'gas' || q === 'file') return q; } catch (e) {}
  try { if (window.parent !== window && window.parent.SD_SHIFT_SRC) return window.parent.SD_SHIFT_SRC; } catch (e) {}
  try { if (window.opener && window.opener.SD_SHIFT_SRC) return window.opener.SD_SHIFT_SRC; } catch (e) {}
  return JK.SHIFT_SRC;
}
/* GASモード：職員ダッシュボードが保存したシフト → 無ければ通行証でGASから受け取る */
async function loadShiftFromGas() {
  const CKEY = 'sd_shift_cache__' + JK.GARDEN;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const s = read('sd_pin_login__' + JK.GARDEN_NAME), h = read('sd_honbu_token');
  const token = (s && s.token) || (h && h.token) || '';
  if (token) {
    try {
      const r = await fetch(JK.LOGIN_GAS, { method: 'POST', body: JSON.stringify({ action: 'shift', token: token, garden: JK.GARDEN_NAME }), redirect: 'follow' });
      const res = await r.json();
      if (res && res.ok && res.data) {
        try { localStorage.setItem(CKEY, JSON.stringify({ key: JK.GARDEN, at: Date.now(), data: res.data })); } catch (e) {}
        return res.data;
      }
    } catch (e) {}
  }
  const c = read(CKEY);
  if (c && c.data) return c.data;
  throw new Error('シフトを読み込めませんでした。職員ダッシュボードにログインしてから、もう一度開いてください');
}
/* 2026-11-13：月度の切り替え。職員ダッシュボードに「今の月度（DATA）」と「前の月度（DATA_PREV）」がある。
   ・はじめは、きょうが入っている月度を開く（新しい月度が始まる前の日は前の月度）
   ・URLの ?m=開始日（例 ?m=2026-10-16）で、どちらの月度を開くか選べる（画面の「前の月度／今の月度」ボタン） */
/* 2026-12-14：opts.archive が true のとき（シフト集計）は、保管している過去の月度（shift-archive/）も選べる。
   index.html から消えた月度（前の月度より前）も、保管ファイルから読んで開ける */
let SHIFT_MONTHS = [];
const SHIFT_ARCHIVE_DIR = 'shift-archive/';
async function loadShiftArchiveIndex() {
  try {
    const r = await fetch(SHIFT_ARCHIVE_DIR + 'index.json', { cache: 'no-store' });
    if (!r.ok) return [];
    const j = await r.json();
    return (j && j.months) || [];
  } catch (e) { return []; }
}
async function loadShiftArchiveMonth(file) {
  const r = await fetch(SHIFT_ARCHIVE_DIR + file, { cache: 'no-store' });
  if (!r.ok) throw new Error('過去の月度のシフトを読めませんでした（' + r.status + '）');
  return r.json();
}
async function loadShift(opts) {
  opts = opts || {};
  if (shiftSrc() === 'gas') { SHIFT_MONTHS = []; return shapeShift(await loadShiftFromGas()); }
  const all = await loadShiftFromFile();
  const list = all.filter((x) => x && x.dates && x.dates.length);
  // index.html にある月度（いちばん新しい内容）を優先し、無い月度だけ保管ファイルから足す
  const months = list.map((x) => ({ pid: x.dates[0].iso, label: (x.period && x.period.label) || '', data: x }));
  if (opts.archive) {
    (await loadShiftArchiveIndex()).forEach((a) => {
      if (a && a.pid && a.file && !months.some((m) => m.pid === a.pid)) months.push({ pid: a.pid, label: a.label || '', file: a.file });
    });
    months.sort((a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0));
  }
  SHIFT_MONTHS = months.map((m) => ({ pid: m.pid, label: m.label }));
  let want = '';
  try { want = new URLSearchParams(location.search).get('m') || ''; } catch (e) {}
  const t = todayIso();
  // はじめは、きょうが入っている月度（index.html の中から）を開く
  const pick = months.find((m) => m.pid === want)
    || months.find((m) => m.data && m.data.dates.some((d) => d.iso === t))
    || months.find((m) => m.data === list[list.length - 1]);
  if (pick.data) return shapeShift(pick.data);
  return shapeShift(await loadShiftArchiveMonth(pick.file));
}
// 月度を切り替えるボタン（前の月度があるときだけ出す）
function drawMonthNav(id, SH) {
  const el = document.getElementById(id);
  if (!el) return;
  const others = SHIFT_MONTHS.filter((m) => m.pid !== SH.pid);
  if (!others.length) { el.innerHTML = ''; return; }
  el.innerHTML = others.map((m) => {
    const word = m.pid < SH.pid ? '前の月度' : '次の月度';
    return '<button type="button" class="btn2" style="margin-top:6px" data-m="' + esc(m.pid) + '">' + word + '（' + esc(m.label) + '）を開く</button>';
  }).join(' ');
  el.querySelectorAll('button[data-m]').forEach((b) => {
    b.onclick = () => {
      const u = new URL(location.href);
      u.searchParams.set('m', b.getAttribute('data-m'));
      location.href = u.toString();
    };
  });
}
function extractObj(s, key) {
  const i = s.indexOf(key);
  if (i < 0) return null;
  const st = i + key.length;
  let depth = 0, inStr = false, escp = false, end = -1;
  for (let j = st; j < s.length; j++) {
    const ch = s[j];
    if (inStr) { if (escp) escp = false; else if (ch === '\\') escp = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = j; break; } }
  }
  return JSON.parse(s.slice(st, end + 1));
}
// [前の月度, 今の月度] を返す（前の月度が無ければ [今の月度] だけ）
/* 2026-12-17：開くのが遅い対策。職員ダッシュボードの中（iframe）や、そこから開いたときは、
   本体がすでに持っているシフト（DATA・DATA_PREV）をそのまま使う。本体ページ（約800KB）を毎回ダウンロードし直さない。
   本体から受け取れないとき（単独で開いたときなど）だけ、今までどおり本体ページを読みに行く */
function shiftFromHost() {
  const hosts = [];
  try { if (window.parent !== window) hosts.push(window.parent); } catch (e) {}
  try { if (window.opener) hosts.push(window.opener); } catch (e) {}
  for (const w of hosts) {
    try {
      if (typeof w.SD_SHIFT_DATA === 'function') {
        const arr = w.SD_SHIFT_DATA();
        if (arr && arr.length && arr[arr.length - 1] && arr[arr.length - 1].dates) return JSON.parse(JSON.stringify(arr.filter(Boolean)));
      }
    } catch (e) {}
  }
  return null;
}
async function loadShiftFromFile() {
  const fromHost = shiftFromHost();
  if (fromHost) return fromHost;
  const res = await fetch(JK.SHIFT_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error('シフトデータを読めませんでした（' + res.status + '）');
  const s = await res.text();
  const cur = extractObj(s, 'const DATA = ');
  if (!cur) throw new Error('シフトデータが見つかりませんでした');
  const prev = extractObj(s, 'const DATA_PREV = ');
  return prev ? [prev, cur] : [cur];
}
function shapeShift(data) {
  const dates = data.dates.map((d) => ({ iso: d.iso, md: d.md, dow: d.dow, event: d.event || '' }));
  const staff = data.staff.map((p) => {
    const m = {}; (p.shifts || []).forEach((x) => { m[x.iso] = x; });
    return { name: p.name, shifts: m };
  });
  return {
    facility: data.facility || '', label: (data.period && data.period.label) || '',
    start: dates[0].md, end: dates[dates.length - 1].md, pid: dates[0].iso, dates, staff
  };
}
function shiftText(sh) {
  if (!sh) return 'シフトなし';
  if (sh.state === 'work' || sh.state === 'training') return (sh.cat || '勤務') + ' ' + (sh.time || '');
  return sh.code || sh.cat || '休み';
}
// シフトから、はじめに選んでおく区分を決める（本人が変えられる）
function defaultKind(sh, kubun) {
  if (!sh) return '';
  const code = (sh.code || '').replace(/\s/g, '');
  if (sh.state === 'work' || sh.state === 'training') return '出勤';
  // 2026-12-15：「特夏土居」「夏特休」「忌引」も特休にする（以前は有休になっていた）
  if (code === '夏休' || /^特/.test(code) || code.indexOf('夏休') >= 0 || code.indexOf('特休') >= 0 || code.indexOf('忌引') >= 0) return '特休';
  if (code.indexOf('有休') >= 0 || sh.state === 'leave') return '有休';
  if (code === '希望休') return '希望休';
  if (code === '欠勤') return '欠勤';
  if (code === '育休') return '';
  return '公休';
}
// 有休・特休の日に支給する時間（シフトに時間があればそれ、なければ職員設定の値＝手入力 か ふだんの勤務時間）
function leavePlanMin(sh, setting) {
  const p = planMin(sh && sh.time, setting && setting.kubun);
  if (p > 0) return p;
  return (setting && +setting.yukyuMin) || 0;
}

/* ---------- 集計 ---------- */
// back = 差し戻し中の内容（{ days, msg, at }）。確定していなくて差し戻し中なら「差し戻し中」（2026-11-10追加）
function calcStaff(shift, staff, recMap, setting, confirmed, back) {
  const kubun = (setting && setting.kubun) || 'パート';
  const today = todayIso();
  const t = { kubun, n: shift.dates.length, done: 0, missing: [], pastMissing: 0, warn: [],
    c: { '出勤': 0, '公休': 0, '希望休': 0, '有休': 0, '特休': 0, '欠勤': 0 },
    plan: 0, diff: 0, chg: 0, work: 0, kyu: 0, chu: 0, yh: 0, ot: 0, late: 0, early: 0 };
  shift.dates.forEach((d) => {
    const r = recMap[d.iso];
    const sh = staff.shifts[d.iso];
    if (!r || !r.kind) { t.missing.push(d.iso); if (d.iso <= today) t.pastMissing++; return; }
    t.done++;
    t.c[r.kind] = (t.c[r.kind] || 0) + 1;
    if (r.kind === '出勤') {
      const p = planMin(sh && (sh.state === 'work' || sh.state === 'training') ? sh.time : '', kubun);
      t.plan += p;
      if (r.mode === 'edit') { t.diff += (+r.min || 0) - p; t.chg++; }
      t.work += r.mode === 'edit' ? (+r.min || 0) : p;
      if (r.kyu === 'yes') t.kyu++;
      if (r.chu === 'yes') t.chu++;
      t.yh += +r.yh || 0; t.ot += +r.ot || 0; t.late += +r.late || 0; t.early += +r.early || 0;
    } else if (r.kind === '有休' || r.kind === '特休') {
      const p = leavePlanMin(sh, setting);
      if (kubun === 'パート') { t.plan += p; if (!p) t.warn.push(d.md + 'の' + r.kind + 'の時間が決まりません'); }
    }
  });
  t.status = confirmed ? '確定' : back ? '差し戻し中' : (t.missing.length === 0 ? '入力完了' : (t.pastMissing > 0 ? '未申告あり' : '入力中'));
  return t;
}
function statusBadge(st) {
  if (st === '対象外') return '<span class="badge" style="background:#ecebe6;color:#57564f">対象外</span>';
  if (st === '差し戻し中') return '<span class="badge b-back">差し戻し中</span>';
  const cls = st === '確定' ? 'b-ok' : st === '未申告あり' ? 'b-ng' : st === '入力完了' ? 'b-blue' : 'b-mid';
  return '<span class="badge ' + cls + '">' + esc(st) + '</span>';
}

/* ---------- 保存先（GAS か、お試しモードの端末保存） ---------- */
function isDemo() { return !JK.GAS_URL; }
function lsGet() { let d; try { d = JSON.parse(localStorage.getItem(JK.LOCAL_KEY)); } catch (e) {} d = d || { recs: {}, conf: {}, set: {} }; d.back = d.back || {}; return d; }
function lsPut(db) { try { localStorage.setItem(JK.LOCAL_KEY, JSON.stringify(db)); } catch (e) {} }
function localApi(action, b) {
  const db = lsGet();
  const k = (n) => JK.GARDEN + '|' + b.pid + '|' + n;
  if (action === 'load') {
    const recs = [], conf = [], settings = [];
    Object.keys(db.recs).forEach((key) => {
      const [g, pid, name] = key.split('|');
      if (g !== JK.GARDEN || pid !== b.pid || (b.name && b.name !== name)) return;
      Object.keys(db.recs[key]).forEach((iso) => recs.push(Object.assign({ name, date: iso }, db.recs[key][iso])));
    });
    Object.keys(db.conf).forEach((key) => {
      const [g, pid, name] = key.split('|');
      if (g === JK.GARDEN && pid === b.pid && (!b.name || b.name === name)) conf.push({ name, at: db.conf[key] });
    });
    Object.keys(db.set).forEach((key) => {
      const [g, name] = key.split('|');
      if (g === JK.GARDEN) settings.push(Object.assign({ name }, db.set[key]));
    });
    const backs = [];
    Object.keys(db.back).forEach((key) => {
      const [g, pid, name] = key.split('|');
      if (g === JK.GARDEN && pid === b.pid && (!b.name || b.name === name)) backs.push(Object.assign({ name }, db.back[key]));
    });
    return { ok: true, recs, conf, settings, backs };
  }
  if (action === 'save') {
    if (db.conf[k(b.name)] && b.by !== '事務') return { ok: false, error: '確定済みのため変更できません' };
    db.recs[k(b.name)] = db.recs[k(b.name)] || {};
    db.recs[k(b.name)][b.rec.date] = Object.assign({}, b.rec, { by: b.by, ts: new Date().toISOString() });
    lsPut(db); return { ok: true };
  }
  // 2026-12-15：まとめて保存（シフト集計の「未申告の日をまとめて入れる」）
  if (action === 'savemany') {
    if (db.conf[k(b.name)] && b.by !== '事務') return { ok: false, error: '確定済みのため変更できません' };
    db.recs[k(b.name)] = db.recs[k(b.name)] || {};
    (b.recs || []).forEach((rec) => { db.recs[k(b.name)][rec.date] = Object.assign({}, rec, { by: b.by, ts: new Date().toISOString() }); });
    lsPut(db); return { ok: true, n: (b.recs || []).length };
  }
  if (action === 'confirm') { db.conf[k(b.name)] = new Date().toISOString(); delete db.back[k(b.name)]; lsPut(db); return { ok: true }; }
  if (action === 'sendback') {
    if (!String(b.msg || '').trim()) return { ok: false, error: '差し戻す理由を入れてください' };
    delete db.conf[k(b.name)]; db.back[k(b.name)] = { days: b.days || [], msg: String(b.msg).trim(), at: new Date().toISOString() }; lsPut(db); return { ok: true };
  }
  if (action === 'clearback') { delete db.back[k(b.name)]; lsPut(db); return { ok: true }; }
  if (action === 'unconfirm') { delete db.conf[k(b.name)]; lsPut(db); return { ok: true }; }
  if (action === 'setting') { db.set[JK.GARDEN + '|' + b.name] = b.setting; lsPut(db); return { ok: true }; }
  return { ok: false, error: 'unknown' };
}
async function api(action, body) {
  body = body || {};
  if (isDemo()) {
    const r = localApi(action, body);
    if (!r.ok) throw new Error(r.error);
    return r;
  }
  const res = await fetch(JK.GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ action, token: JK.TOKEN, garden: JK.GARDEN, facility: JK.FACILITY_CODE }, body))
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || '保存先でエラーが起きました');
  return j;
}
// load の結果を { name: { iso: rec } } の形にまとめる
function groupLoad(r) {
  const recs = {}, conf = {}, set = {}, master = {}, back = {};
  (r.recs || []).forEach((x) => { (recs[x.name] = recs[x.name] || {})[x.date] = x; });
  (r.conf || []).forEach((x) => { conf[x.name] = x.at; });
  (r.settings || []).forEach((x) => { set[x.name] = x; });
  (r.master || []).forEach((x) => { if (x.kubun) master[nkey(x.name)] = x.kubun; });
  (r.backs || []).forEach((x) => { back[x.name] = { days: x.days || [], msg: x.msg || '', at: x.at || '' }; });
  return { recs, conf, set, master, back };
}

/* ---------- 1日の申告フォーム ---------- */
function hourOpts(from, to, cur) {
  let h = ''; for (let i = from; i <= to; i++) h += '<option value="' + i + '"' + (String(cur) === String(i) ? ' selected' : '') + '>' + i + '</option>';
  return h;
}
function minOpts(cur) {
  let h = ''; for (let i = 0; i < 60; i += JK.MIN_STEP) { const v = String(i).padStart(2, '0'); h += '<option value="' + v + '"' + (String(cur) === v ? ' selected' : '') + '>' + v + '</option>'; }
  return h;
}
function splitMin(min) { min = +min || 0; return { h: String(Math.floor(min / 60)), m: String(Math.round(min % 60 / JK.MIN_STEP) * JK.MIN_STEP % 60).padStart(2, '0') }; }

/*
  ctx = { pid, name, kubun, parking, date:{iso,md,dow,event}, sh, rec, locked, by, onSaved }
*/
function renderForm(el, ctx) {
  const p = planMin(ctx.sh && (ctx.sh.state === 'work' || ctx.sh.state === 'training') ? ctx.sh.time : '', ctx.kubun);
  const r = ctx.rec || {};
  const sp = splitMin(r.mode === 'edit' ? r.min : p);
  const st = {
    kind: r.kind || defaultKind(ctx.sh, ctx.kubun),
    mode: r.mode || (p > 0 ? 'plan' : 'edit'),
    h: sp.h, m: sp.m,
    kyu: r.kyu || '', chu: r.chu || '',
    ex: { '時間有休': +r.yh > 0, '残業': +r.ot > 0, '遅刻': +r.late > 0, '早退': +r.early > 0 },
    yh: String(+r.yh || 1),
    ot: splitMin(r.ot), late: splitMin(r.late), early: splitMin(r.early),
    err: '', msg: ''
  };
  if (p === 0) st.mode = 'edit';
  const lock = !!ctx.locked;
  const dis = lock ? ' disabled' : '';
  const kinds = ctx.kubun === '正規' ? JK.SEI_KINDS : JK.PART_KINDS;

  function pill(label, key, noTxt, yesTxt) {
    return '<div class="row"><span class="ic">' + label + '</span><div class="pill" role="group" aria-label="' + label + '">' +
      '<button type="button" data-act="' + key + '" data-v="no" class="no' + (st[key] === 'no' ? ' on' : '') + '" aria-pressed="' + (st[key] === 'no') + '"' + dis + '>' + noTxt + '</button>' +
      '<button type="button" data-act="' + key + '" data-v="yes" class="yes' + (st[key] === 'yes' ? ' on' : '') + '" aria-pressed="' + (st[key] === 'yes') + '"' + dis + '>' + yesTxt + '</button></div></div>';
  }
  // 2026-12-17：見出し（＋注意書き）を1行、その下に「□時間□分」を1行で並べる形に変更
  function timeRow(label, key, note) {
    return '<div class="timebox stack"><div class="tl">' + label + (note ? '<span class="tn">（' + note + '）</span>' : '') + '</div>' +
      '<div class="tsel"><select data-f="' + key + '.h" aria-label="' + label + 'の時間"' + dis + '>' + hourOpts(0, 5, st[key].h) + '</select><span>時間</span>' +
      '<select data-f="' + key + '.m" aria-label="' + label + 'の分"' + dis + '>' + minOpts(st[key].m) + '</select><span>分</span></div></div>';
  }
  function summary() {
    if (!st.kind) return '区分を選んでください';
    const a = [st.kind];
    if (st.kind === '出勤') {
      a.push('勤務 ' + (st.mode === 'plan' ? fmtJP(p) + '（予定どおり）' : st.h + '時間' + st.m + '分'));
      if (ctx.kubun === '正規') {
        if (st.ex['時間有休']) a.push('時間有休 ' + st.yh + '時間');
        ['残業', '遅刻', '早退'].forEach((k) => { const o = st[{ '残業': 'ot', '遅刻': 'late', '早退': 'early' }[k]]; if (st.ex[k]) a.push(k + ' ' + o.h + '時間' + o.m + '分'); });
        if (ctx.parking) a.push('駐車場 ' + (st.chu === 'yes' ? '利用' : st.chu === 'no' ? '利用なし' : '未選択'));
      } else {
        a.push('給食 ' + (st.kyu === 'yes' ? '食べた' : st.kyu === 'no' ? '食べない' : '未選択'));
        a.push('駐車場 ' + (st.chu === 'yes' ? '利用' : st.chu === 'no' ? '利用なし' : '未選択'));
      }
    }
    return a.join(' ／ ');
  }
  // 勤務実績（予定どおり／時間を変更）。パート・正規 共通
  // 正規は2026-11-13追加：当日に遅番などへ変わったときに、働いた時間を入れられるように
  function kinmuHTML() {
    let h = '<div><div class="lbl">勤務実績</div><div class="chips">' +
      '<button type="button" class="chip' + (st.mode === 'plan' ? ' on' : '') + '" data-act="mode" data-v="plan"' + (p ? dis : ' disabled') + '>予定どおり' + (p ? '（' + fmtJP(p) + '）' : '') + '</button>' +
      '<button type="button" class="chip' + (st.mode === 'edit' ? ' on' : '') + '" data-act="mode" data-v="edit"' + dis + '>時間を変更</button></div>' +
      (p ? '' : '<div class="muted" style="margin-top:6px">この日はシフトに勤務時間がないので、働いた時間を入れてください。</div>') + '</div>';
    if (st.mode === 'edit') h += '<div class="timebox stack"><div class="tl">働いた時間<span class="tn">（休憩をのぞいた時間）</span></div>' +
      '<div class="tsel"><select data-f="h" aria-label="時間"' + dis + '>' + hourOpts(0, 12, st.h) + '</select><span>時間</span><select data-f="m" aria-label="分"' + dis + '>' + minOpts(st.m) + '</select><span>分</span></div></div>';
    return h;
  }
  function html() {
    let h = '<div class="box"><div class="row"><h3>' + esc(ctx.date.md) + '（' + esc(ctx.date.dow) + '）の申告</h3>' +
      (lock ? '<span class="badge b-ok">確定済み</span>' : (ctx.rec ? '<span class="badge b-ok">申告済み</span>' : '<span class="badge b-ng">未申告</span>')) + '</div>';
    h += '<div class="muted">シフト：' + esc(shiftText(ctx.sh)) + (p ? '（実働 ' + fmtJP(p) + '）' : '') + (ctx.date.event ? '<br>行事：' + esc(ctx.date.event) : '') + '</div>';
    h += '<div class="chips">' + kinds.map((k) => '<button type="button" class="chip' + (st.kind === k ? ' on' : '') + '" data-act="kind" data-v="' + k + '" aria-pressed="' + (st.kind === k) + '"' + dis + '>' + k + '</button>').join('') + '</div>';
    if (st.kind === '出勤') {
      h += kinmuHTML();
      if (ctx.kubun === '正規') {
        h += '<div><div class="lbl">あてはまるものがあれば選ぶ（複数可）</div><div class="chips">' +
          JK.SEI_EXTRAS.map((k) => '<button type="button" class="chip' + (st.ex[k] ? ' on' : '') + '" data-act="ex" data-v="' + k + '" aria-pressed="' + !!st.ex[k] + '"' + dis + '>' + k + '</button>').join('') + '</div></div>';
        if (st.ex['時間有休']) h += '<div class="timebox"><span class="tl">時間有休</span><select data-f="yh" aria-label="時間有休の時間"' + dis + '>' + hourOpts(1, 7, st.yh) + '</select><span>時間</span></div>';
        if (st.ex['残業']) h += timeRow('残業', 'ot');
        if (st.ex['遅刻']) h += timeRow('遅刻', 'late', '時間有休を使った分は含めません');
        if (st.ex['早退']) h += timeRow('早退', 'early', '時間有休を使った分は含めません');
        if (ctx.parking) h += '<div style="height:1px;background:#d6dcef"></div>' + pill('駐車場', 'chu', '利用なし', '利用');
      } else {
        h += '<div style="height:1px;background:#d6dcef"></div>' + pill('給食', 'kyu', '食べない', '食べた') + pill('駐車場', 'chu', '利用なし', '利用');
      }
    } else if (st.kind) {
      h += '<div class="note">休暇の日は、ほかの入力はいりません。</div>';
    }
    h += '<div class="sum"><span style="color:#4a4a46">申告内容：</span><b>' + esc(summary()) + '</b></div>';
    if (!lock) h += '<button type="button" class="btn" data-act="save">この内容で申告</button>';
    h += '<div class="err" role="alert">' + esc(st.err) + '</div>' + (st.msg ? '<div class="okmsg">' + esc(st.msg) + '</div>' : '') + '</div>';
    return h;
  }
  function draw() { el.innerHTML = html(); }
  function build() {
    const rec = { date: ctx.date.iso, kind: st.kind, mode: '', min: 0, kyu: 'no', chu: 'no', yh: 0, ot: 0, late: 0, early: 0 };
    if (st.kind === '出勤') {
      rec.mode = st.mode;
      rec.min = st.mode === 'edit' ? (+st.h * 60 + +st.m) : p;
      if (ctx.kubun === '正規') {
        rec.yh = st.ex['時間有休'] ? +st.yh : 0;
        rec.ot = st.ex['残業'] ? (+st.ot.h * 60 + +st.ot.m) : 0;
        rec.late = st.ex['遅刻'] ? (+st.late.h * 60 + +st.late.m) : 0;
        rec.early = st.ex['早退'] ? (+st.early.h * 60 + +st.early.m) : 0;
        rec.kyu = '';
        rec.chu = ctx.parking ? st.chu : '';
      } else {
        rec.kyu = st.kyu; rec.chu = st.chu;
      }
    } else if (ctx.kubun === '正規') { rec.kyu = ''; rec.chu = ctx.parking ? 'no' : ''; }
    return rec;
  }
  function validate() {
    if (!st.kind) return '区分を選んでください';
    if (st.kind !== '出勤') return '';
    if (st.mode === 'edit' && +st.h === 0 && +st.m === 0) return '働いた時間を入れてください';
    if (ctx.kubun === '正規') {
      for (const [k, f] of [['残業', 'ot'], ['遅刻', 'late'], ['早退', 'early']]) if (st.ex[k] && +st[f].h === 0 && +st[f].m === 0) return k + 'の時間を入れてください';
      if (ctx.parking && !st.chu) return '駐車場の「利用なし／利用」を選んでください';
    } else {
      if (!st.kyu || !st.chu) return '給食と駐車場の両方を選んでください';
    }
    return '';
  }
  async function save() {
    const e = validate();
    if (e) { st.err = e; st.msg = ''; draw(); return; }
    st.err = ''; st.msg = '保存しています…'; draw();
    try {
      const rec = build();
      await api('save', { pid: ctx.pid, name: ctx.name, rec, by: ctx.by });
      st.msg = '申告しました';
      if (ctx.onSaved) ctx.onSaved(rec); else draw();
    } catch (er) { st.msg = ''; st.err = er.message; draw(); }
  }
  el.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled || lock) return;
    const a = b.dataset.act, v = b.dataset.v;
    st.err = ''; st.msg = '';
    if (a === 'save') { save(); return; }
    if (a === 'kind') st.kind = v;
    else if (a === 'mode') st.mode = v;
    else if (a === 'kyu' || a === 'chu') st[a] = v;
    else if (a === 'ex') st.ex[v] = !st.ex[v];
    draw();
  };
  el.onchange = (e) => {
    const s = e.target.closest('select[data-f]');
    if (!s) return;
    const f = s.dataset.f.split('.');
    if (f.length === 2) st[f[0]][f[1]] = s.value; else st[f[0]] = s.value;
    st.err = ''; st.msg = '';
    draw();
  };
  draw();
}

/* ---------- 1か月の表 ---------- */
// backDays = 差し戻しで「直してほしい日」の配列（その行に印を付ける）
function monthTableHTML(shift, staff, recMap, kubun, parking, backDays) {
  const today = todayIso();
  const bd = backDays || [];
  let h = '<div class="tblwrap"><table class="mt"><thead><tr><th>日付</th><th>シフト</th><th>区分</th>';
  h += kubun === '正規' ? '<th>勤務変更</th><th>時有</th><th>残業</th><th>遅刻</th><th>早退</th>' + (parking ? '<th>駐車</th>' : '') : '<th>勤務</th><th>給食</th><th>駐車</th>';
  h += '</tr></thead><tbody>';
  shift.dates.forEach((d) => {
    const r = recMap[d.iso], sh = staff.shifts[d.iso];
    const isBack = bd.indexOf(d.iso) >= 0;
    const cls = (isBack ? 'back ' : '') + (d.iso === today ? 'today ' : '') + (!r && d.iso <= today ? 'miss ' : '') + 'click';
    h += '<tr class="' + cls + '" data-date="' + d.iso + '"><td><b class="' + dowClass(d.dow) + '">' + esc(d.md) + ' ' + esc(d.dow) + '</b>' + (isBack ? ' <span class="bk">要修正</span>' : '') + '</td><td style="font-size:12px;color:#4a4a46">' + esc(shiftText(sh)) + '</td>';
    if (!r) {
      const cols = kubun === '正規' ? (parking ? 6 : 5) : 3;
      h += '<td colspan="' + (cols + 1) + '" style="color:' + (d.iso <= today ? '#b3261e' : '#8a8a85') + ';font-weight:700">' + (d.iso <= today ? '未申告（押して入力）' : '—') + '</td></tr>';
      return;
    }
    /* 区分の文字色（2026-12-14追加）：出勤＝黒のまま、公休＝赤、有休＝青、特休＝オレンジ */
    const KIND_COLOR = { '公休': '#c62828', '有休': '#1e5bd8', '特休': '#e67300' };
    h += '<td><b' + (KIND_COLOR[r.kind] ? ' style="color:' + KIND_COLOR[r.kind] + '"' : '') + '>' + esc(r.kind) + '</b></td>';
    const w = r.kind === '出勤';
    if (kubun === '正規') {
      h += '<td class="num">' + (w && r.mode === 'edit' ? fmtHM(r.min) + '<span style="font-size:11px;color:#2a49a8"> 変更</span>' : '') + '</td>' +
        '<td class="num">' + (w && +r.yh ? r.yh + 'h' : '') + '</td><td class="num">' + (w && +r.ot ? fmtHM(r.ot) : '') + '</td><td class="num">' + (w && +r.late ? fmtHM(r.late) : '') + '</td><td class="num">' + (w && +r.early ? fmtHM(r.early) : '') + '</td>' + (parking ? '<td>' + (r.chu === 'yes' ? '○' : '') + '</td>' : '');
    } else {
      h += '<td class="num">' + (w ? fmtHM(r.min) + (r.mode === 'edit' ? '<span style="font-size:11px;color:#2a49a8"> 変更</span>' : '') : '') + '</td><td>' + (r.kyu === 'yes' ? '○' : '') + '</td><td>' + (r.chu === 'yes' ? '○' : '') + '</td>';
    }
    h += '</tr>';
  });
  return h + '</tbody></table></div>';
}
/* ---------- わたしの単価・給与の目安（パートのみ、2026-11-17追加） ----------
   給与＝（⑥＋⑦）×時給、交通費＝（出勤＋有休）×交通費単価（締め用Excelと同じ）、給食＝回数×250円、駐車場＝日数×150円
   ・きょうまで … 月度の初日からきょうまでに申告した分
   ・月度末まで（見込み）… きょうまでの申告＋まだ申告していない日はシフトどおりとして計算
       （給食・駐車場は、ここまでの勤務日と同じ割合で使うとして計算） */
function payCalc(shift, staff, recMap, setting) {
  const today = todayIso();
  const upto = {};
  Object.keys(recMap || {}).forEach((iso) => { if (iso <= today) upto[iso] = recMap[iso]; });
  const a = calcStaff(shift, staff, upto, setting, false, null);
  // 見込み：申告していない日をシフトから補う
  const full = Object.assign({}, recMap || {});
  const t0 = calcStaff(shift, staff, recMap || {}, setting, false, null);
  const rateK = t0.c['出勤'] ? t0.kyu / t0.c['出勤'] : 0, rateC = t0.c['出勤'] ? t0.chu / t0.c['出勤'] : 0;
  let addWork = 0;
  shift.dates.forEach((d) => {
    if (full[d.iso] && full[d.iso].kind) return;
    const k = defaultKind(staff.shifts[d.iso], setting.kubun);
    if (!k) return;
    full[d.iso] = { kind: k, mode: '', min: 0, kyu: '', chu: '' };
    if (k === '出勤') addWork++;
  });
  const b = calcStaff(shift, staff, full, setting, false, null);
  const pick = (t, extraK, extraC) => ({
    min: t.plan + t.diff, days: t.c['出勤'] + t.c['有休'],
    kyu: t.kyu + (extraK || 0), chu: t.chu + (extraC || 0)
  });
  return {
    ended: shift.dates[shift.dates.length - 1].iso < today,
    started: shift.dates[0].iso <= today,
    today: pick(a), end: pick(b, Math.round(addWork * rateK), Math.round(addWork * rateC)),
    todayMissing: shift.dates.some((d) => d.iso === today) && !(recMap && recMap[today] && recMap[today].kind)
  };
}
function yen(n) { return Math.round(n || 0).toLocaleString('ja-JP') + '円'; }
function payHTML(shift, staff, recMap, setting) {
  const p = payCalc(shift, staff, recMap, setting);
  const W = setting.wage, F = setting.fare, K = JK.KYUSHOKU_YEN, C = JK.PARKING_YEN;
  const unit = (v, suf) => v ? '<b>' + v.toLocaleString('ja-JP') + '</b> 円' + suf : '<span class="pu-none">事務が設定します</span>';
  let h = '<div class="paybox"><div class="pt">わたしの単価</div><table class="pu">' +
    '<tr><th>時給</th><td>' + unit(W, '') + '</td></tr>' +
    // 時給が入っていて交通費単価が0の人は「支給なし」（未設定と区別する）
    '<tr><th>交通費単価</th><td>' + (!F && W ? '<b>0</b> 円（支給なし）' : unit(F, '／1日（往復）')) + '</td></tr>' +
    '<tr><th>給食</th><td><b>' + K + '</b> 円／1食 <span class="pu-fix">固定</span></td></tr>' +
    '<tr><th>駐車場</th><td><b>' + C + '</b> 円／1日 <span class="pu-fix">固定</span></td></tr></table>';
  const one = !p.started || p.ended;   // 月度が終わった（またはまだ始まっていない）ときは1列
  const cell = (q, k) => {
    if (k === 'w') return '<td>' + fmtJP(q.min) + '<br><b>' + (W ? yen(q.min / 60 * W) : '—') + '</b></td>';
    if (k === 'f') return '<td>' + q.days + '日<br><b>' + (F || W ? yen(q.days * F) : '—') + '</b></td>';
    if (k === 'k') return '<td>' + q.kyu + '食<br><b>' + yen(q.kyu * K) + '</b></td>';
    return '<td>' + q.chu + '日<br><b>' + yen(q.chu * C) + '</b></td>';
  };
  const last = shift.dates[shift.dates.length - 1].md;
  h += '<table class="pm"><thead><tr><th></th>' + (one ? '<th>' + (p.ended ? 'この月度' : '見込み') + '<br><span>（〜' + esc(last) + '）</span></th>'
    : '<th>きょうまで<br><span>（' + esc(shift.dates[0].md) + '〜' + esc(todayMd()) + '）</span></th><th>月度末まで（見込み）<br><span>（〜' + esc(last) + '）</span></th>') + '</tr></thead><tbody>';
  [['給与', 'w'], ['交通費', 'f'], ['給食', 'k'], ['駐車場', 'c']].forEach((x) => {
    h += '<tr><th>' + x[0] + '</th>' + (one ? cell(p.ended ? p.today : p.end, x[1]) : cell(p.today, x[1]) + cell(p.end, x[1])) + '</tr>';
  });
  h += '</tbody></table>';
  if (!one && p.todayMissing) h += '<div class="pu-note">※きょうの申告がまだです（申告すると「きょうまで」に入ります）</div>';
  h += '<div class="pu-note">目安です。給与＝（予定の時間＋変えた時間）×時給、交通費＝（出勤＋有休の日数）×単価。見込みは、まだ申告していない日をシフトどおりとして計算しています。</div></div>';
  return h;
}
function todayMd() { const d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate(); }
function statsHTML(t) {
  const cells = t.kubun === '正規'
    ? [[fmtHM(t.ot), '残業合計'], [t.c['有休'] + '日 ' + t.yh + 'h', '有休・時間有休'], [fmtHM(t.late + t.early), '遅刻・早退']]
    : [[fmtHM(t.work), '勤務合計'], [t.kyu + '回', '給食'], [t.chu + '回', '駐車場']];
  return '<div class="stats">' + cells.map((c) => '<div><b>' + esc(c[0]) + '</b><span>' + c[1] + '</span></div>').join('') +
    '<div><b class="r">' + t.missing.length + '日</b><span>未申告</span></div></div>';
}

/* ---------- 差し戻しのお知らせ（2026-11-10追加） ---------- */
// 日付（2026-11-03）→「11/3（火）」
function backDayLabel(shift, iso) {
  const d = shift.dates.find((x) => x.iso === iso);
  return d ? d.md + '（' + d.dow + '）' : iso;
}
function backAt(at) {
  const m = String(at || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? (+m[2]) + '/' + (+m[3]) : '';
}
