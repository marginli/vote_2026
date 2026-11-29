"use strict";
const POLL_MS = 5000;
// 公開版發布時，GitHub Actions 會把 __APP_VERSION__ 換成這次的版本號
const APP_VERSION = "__APP_VERSION__";

// 網頁開著時如果發布了新版本，自動重新載入一次（每個版本最多一次，避免無限重載）
function checkVersion(d) {
  if (!d.app_version || APP_VERSION.startsWith("__") || d.app_version === APP_VERSION) return;
  const key = "reloaded-for-" + d.app_version;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch (e) { /* 無痕模式 */ }
  location.reload();
}
const PARTY = [
  ["民主進步黨", "var(--dpp)"], ["中國國民黨", "var(--kmt)"], ["台灣民眾黨", "var(--tpp)"],
  ["時代力量", "var(--npp)"], ["台灣基進", "var(--tsp)"], ["親民黨", "var(--pfp)"],
  ["無黨籍", "var(--ind)"],
];
const SHORT = {"民主進步黨": "民進黨", "中國國民黨": "國民黨", "台灣民眾黨": "民眾黨", "無黨籍及未經政黨推薦": "無黨籍"};
// 現任縣市長（2026 選舉前）。不是來自中選會開票網站，來源見頁尾。
const INCUMBENT = {
  "臺北市": ["蔣萬安", "中國國民黨"], "新北市": ["侯友宜", "中國國民黨"], "桃園市": ["張善政", "中國國民黨"],
  "臺中市": ["盧秀燕", "中國國民黨"], "臺南市": ["黃偉哲", "民主進步黨"], "高雄市": ["陳其邁", "民主進步黨"],
  "宜蘭縣": ["林姿妙", "中國國民黨", "2024/12/31 起停職，由副縣長林茂盛代理"],
  "新竹縣": ["楊文科", "中國國民黨"],
  "苗栗縣": ["鍾東錦", "中國國民黨", "2022 年以無黨籍當選，2025/9 恢復國民黨籍"],
  "彰化縣": ["王惠美", "中國國民黨"], "南投縣": ["許淑華", "中國國民黨"], "雲林縣": ["張麗善", "中國國民黨"],
  "嘉義縣": ["翁章梁", "民主進步黨"], "屏東縣": ["周春米", "民主進步黨"], "臺東縣": ["饒慶鈴", "中國國民黨"],
  "花蓮縣": ["徐榛蔚", "中國國民黨"], "澎湖縣": ["陳光復", "民主進步黨"], "基隆市": ["謝國樑", "中國國民黨"],
  "新竹市": ["高虹安", "無黨籍", "2022 年以民眾黨籍當選，2024/7 退黨"],
  "嘉義市": ["黃敏惠", "中國國民黨"], "金門縣": ["陳福海", "無黨籍"], "連江縣": ["王忠銘", "中國國民黨"],
};
const state = {data: null, tab: location.hash.slice(1) || "mayor", lastOk: null, lastErr: null, prev: new Map(), filter: ""};

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const num = (s) => { const n = parseFloat(String(s ?? "").replace(/,/g, "")); return isNaN(n) ? 0 : n; };
const fmt = (n) => Math.round(n).toLocaleString("zh-TW");
const color = (p) => (PARTY.find(([k]) => (p || "").includes(k)) || [0, "var(--other)"])[1];

function candidates(item) {
  const t = (item.tables || [])[0];
  if (!t) return [];
  const h = t.headers || [];
  const col = (re) => h.findIndex((x) => re.test(x));
  const iNo = col(/號次/), iName = col(/姓名/), iSex = col(/性別/), iV = col(/得票數/), iP = col(/得票率/),
    iParty = col(/政黨/), iWin = col(/當選|註記/);
  return t.rows.map((r) => ({
    no: r[iNo], name: r[iName], sex: r[iSex], votes: num(r[iV]), pct: num(r[iP]), party: r[iParty] || "",
    // 中選會註記：◎ 當選、● 婦女應當選、- 排擠、? 同票待抽籤、＜ 未達最低當選票數
    elected: iWin >= 0 && /◎|●|當選|\*|★|elected/i.test(r[iWin] || ""),
    mark: iWin >= 0 ? (r[iWin] || "").trim() : "",
    hasWinCol: iWin >= 0,
  })).sort((a, b) => b.votes - a.votes);
}

function changed(key, value) {
  const old = state.prev.get(key);
  state.prev.set(key, value);
  return old !== undefined && old !== value;
}

function progress(item) {
  const m = item.meta || {};
  if (!m.total) return "";
  const pct = (100 * m.reported) / m.total;
  return `<div class="sub">已送投票所 ${fmt(m.reported)} / ${fmt(m.total)}（${pct.toFixed(1)}%）${m.seats ? `・應選 ${m.seats} 人` : ""}${m.women_seats ? `（婦女保障 ${m.women_seats}）` : ""}${item.cec_updated ? `・中選會 ${esc(item.cec_updated)}` : ""}</div>
    <div class="progress"><i style="width:${pct}%"></i></div>`;
}

function srcLink(item) {
  return `<a href="${esc(item.url)}" target="_blank" rel="noopener" title="這張卡片的數字出處">中選會原始頁面 ↗</a>`;
}

function incumbentLine(county) {
  const inc = INCUMBENT[county];
  if (!inc) return "";
  const [name, party, note] = inc;
  return `<div class="incumbent"><i style="background:${color(party)}"></i>現任：${esc(name)}（${esc(SHORT[party] || party)}）${note ? `<small>${esc(note)}</small>` : ""}</div>`;
}

function candCard(item, label, county) {
  const cs = candidates(item);
  const seats = (item.meta && item.meta.seats) || 1;
  const done = item.meta && item.meta.total && item.meta.reported === item.meta.total;
  const max = Math.max(1, ...cs.map((c) => c.pct));
  const rows = cs.map((c, i) => {
    const key = `${item.id}|${c.no}`;
    const fl = changed(key, c.votes) ? " flash" : "";
    let badge = "";
    if (c.elected) badge = `<span class="badge win">${c.mark === "●" ? "婦女保障當選" : "當選"}</span>`;
    else if (c.mark === "-") badge = `<span class="badge gray">因婦女保障排擠</span>`;
    else if (c.mark === "?") badge = `<span class="badge">同票待抽籤</span>`;
    else if (c.mark === "＜" || c.mark === "<") badge = `<span class="badge gray">未達最低當選票數</span>`;
    else if (!c.hasWinCol && i < seats && c.votes > 0) badge = `<span class="badge">${done ? "得票前" + seats : "暫時領先"}</span>`;
    const cut = seats > 1 && i === seats - 1 && cs.length > seats ? `<div class="cutoff" style="grid-column:1/-1">— 應選 ${seats} 席分界 —</div>` : "";
    return `<div class="cand${i < seats ? " lead" : ""}${fl}">
      <div class="name">${esc(c.name)}<small>${esc(c.no)}號・${esc(SHORT[c.party] || c.party)}</small>${badge}</div>
      <div class="votes">${fmt(c.votes)}<small>${c.pct.toFixed(2)}%</small></div>
      <div class="bar"><i style="width:${(100 * c.pct) / max}%;background:${color(c.party)}"></i></div>${cut}</div>`;
  }).join("");
  return `<section class="card" data-search="${esc(label + " " + cs.map((c) => c.name).join(" "))}">
    <div class="card-head"><h2>${esc(label)}</h2>${srcLink(item)}</div>
    ${county ? incumbentLine(county) : ""}
    ${progress(item)}
    ${item.error ? `<div class="err">讀取中選會失敗（${esc(item.error)}），顯示上次的資料</div>` : ""}
    ${rows || `<div class="sub">尚無資料</div>`}
  </section>`;
}

function refNumbers(item) {
  const out = {};
  for (const t of item.tables || []) {
    (t.headers || []).forEach((h, i) => { out[h] = (t.rows[0] || [])[i]; });
  }
  return out;
}

function renderReferendum(sec) {
  const [nat, ...counties] = sec.items;
  const n = refNumbers(nat);
  const a = num(n["同意票數"]), d = num(n["不同意票數"]), tot = a + d || 1;
  const ratio = num(n["有效同意票數對投票權人總數百分比%"]);
  changed("ref-a", a); changed("ref-d", d);
  const q = sec.question || {};
  const main = `<section class="card ref-main">
    <div class="card-head"><h2>${esc(q.title || "全國性公民投票")}</h2>${srcLink(nat)}</div>
    <div class="ref-q">${esc(q.text || "")}</div>
    ${progress(nat)}
    <div class="split"><div class="a" style="width:${(100 * a) / tot}%">同意 ${fmt(a)}（${((100 * a) / tot).toFixed(2)}%）</div>
      <div class="d" style="width:${(100 * d) / tot}%">不同意 ${fmt(d)}（${((100 * d) / tot).toFixed(2)}%）</div></div>
    <div class="sub" style="margin-top:10px">通過門檻：同意票多於不同意票，且有效同意票達投票權人總數 1/4（25%）。目前 ${ratio.toFixed(2)}%，${a > d ? "同意多於不同意" : "不同意多於或等於同意"}。</div>
    <div class="thresh"><i style="width:${Math.min(100, ratio * 2)}%"></i><em style="left:50%" title="25% 門檻"></em></div>
    <div class="sub" style="display:flex;justify-content:space-between"><span>0%</span><span>門檻 25%</span><span>50%</span></div>
    <div class="kv">${Object.entries(n).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>
  </section>`;
  const rows = counties.map((c) => {
    const x = refNumbers(c), ca = num(x["同意票數"]), cd = num(x["不同意票數"]), ct = ca + cd || 1, m = c.meta || {};
    const fl = changed(`${c.id}|a`, ca) ? ' class="flash"' : "";
    return `<tr${fl}><td><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a></td>
      <td>${m.total ? `${fmt(m.reported)}/${fmt(m.total)}` : "-"}</td><td>${fmt(ca)}</td><td>${fmt(cd)}</td>
      <td>${((100 * ca) / ct).toFixed(2)}%</td><td class="hide-sm"><span class="mini"><i style="width:${(100 * ca) / ct}%"></i></span></td>
      <td>${x["已完成投票所投票率%"] ? esc(x["已完成投票所投票率%"]) + "%" : "-"}</td></tr>`;
  }).join("");
  return main + `<div class="sub">各縣市（點縣市名稱可看中選會原始頁面）</div><div class="table-wrap"><table class="list"><thead><tr><th>縣市</th><th>已送/總所</th><th>同意</th><th>不同意</th><th>同意率</th><th class="hide-sm"></th><th>投票率</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + pieCard("全國同意／不同意票數比例", "公投沒有政黨候選人，所以這一頁的圓餅圖改用全國的同意票與不同意票。票數來源：中選會。",
      [{label: "同意", value: a, color: "var(--agree)", isVote: true}, {label: "不同意", value: d, color: "var(--disagree)", isVote: true}]);
}

// 圓餅圖分類：主要政黨各自一塊，其餘小黨合併成「其他政黨」（避免顏色重複）
const PIE_GROUPS = [
  ["民主進步黨", "民進黨"], ["中國國民黨", "國民黨"], ["台灣民眾黨", "民眾黨"], ["時代力量", "時代力量"],
  ["台灣基進", "台灣基進"], ["親民黨", "親民黨"], ["無黨籍", "無黨籍"],
];
function pieGroup(party) {
  const g = PIE_GROUPS.find(([k]) => (party || "").includes(k));
  return g ? {key: g[1], color: color(g[0])} : {key: "其他政黨", color: "var(--other)"};
}

function pieSVG(slices, size = 200) {
  const total = slices.reduce((a, x) => a + x.value, 0);
  const r = size / 2, ir = r * 0.58, c = r;
  const pt = (rad, a) => [c + rad * Math.sin(a), c - rad * Math.cos(a)];
  let a0 = 0;
  const paths = slices.filter((x) => x.value > 0).map((x) => {
    const pct = x.value / total;
    const a1 = a0 + pct * 2 * Math.PI;
    let d;
    if (pct >= 0.9999) {
      d = `M${c} ${c - r}A${r} ${r} 0 1 1 ${c - 0.01} ${c - r}L${c - 0.01} ${c - ir}A${ir} ${ir} 0 1 0 ${c} ${c - ir}Z`;
    } else {
      const big = a1 - a0 > Math.PI ? 1 : 0;
      const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1), [x2, y2] = pt(ir, a1), [x3, y3] = pt(ir, a0);
      d = `M${x0} ${y0}A${r} ${r} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${ir} ${ir} 0 ${big} 0 ${x3} ${y3}Z`;
    }
    a0 = a1;
    return `<path d="${d}" fill="${x.color}" stroke="var(--card)" stroke-width="2" stroke-linejoin="round"><title>${esc(x.label)}：${fmt(x.value)} 票（${(100 * pct).toFixed(2)}%）</title></path>`;
  }).join("");
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="圓餅圖">${paths}
    <text x="${c}" y="${c - 4}" text-anchor="middle" class="pie-center-label">總票數</text>
    <text x="${c}" y="${c + 16}" text-anchor="middle" class="pie-center-value">${fmt(total)}</text></svg>`;
}

function pieCard(title, note, slices) {
  const total = slices.reduce((a, x) => a + x.value, 0);
  if (!total) return `<section class="card pie-card"><h2>${esc(title)}</h2><div class="sub">尚無票數</div></section>`;
  const legend = slices.map((x) => `<tr><td><i style="background:${x.color}"></i>${esc(x.label)}</td>
    <td>${fmt(x.value)}</td><td><b>${((100 * x.value) / total).toFixed(2)}%</b></td></tr>`).join("");
  return `<section class="card pie-card"><h2>${esc(title)}</h2>
    <div class="pie-body">${pieSVG(slices)}
      <table class="pie-legend"><thead><tr><th>${esc(slices.length && slices[0].isVote ? "選項" : "政黨")}</th><th>票數</th><th>比例</th></tr></thead><tbody>${legend}</tbody></table></div>
    <div class="sub">${note}</div></section>`;
}

function partyPie(sec) {
  const sums = new Map();
  for (const it of sec.items) {
    for (const c of candidates(it)) {
      const g = pieGroup(c.party);
      const cur = sums.get(g.key) || {label: g.key, color: g.color, value: 0};
      cur.value += c.votes;
      sums.set(g.key, cur);
    }
  }
  const slices = [...sums.values()].filter((x) => x.value > 0)
    .sort((a, b) => (a.label === "其他政黨") - (b.label === "其他政黨") || b.value - a.value);
  const scope = {"mayor": "全國 22 縣市長", "yilan-city-mayor": "宜蘭市長", "yilan-council": "宜蘭縣議員 13 個選區",
    "yilan-city-reps": "宜蘭市民代表 4 個選區", "yilan-city-village": "宜蘭市 38 個里長"}[sec.id] || sec.name;
  return pieCard(`${scope}：政黨票數比例`,
    `把這一頁所有候選人目前的得票數，依中選會頁面上的「推薦之政黨」加總；民進黨、國民黨、民眾黨、時代力量、台灣基進、親民黨、無黨籍以外的政黨合併為「其他政黨」。只計已回報的投票所，數字會隨開票變動。票數來源：中選會。`,
    slices);
}

function renderSection(sec) {
  if (sec.kind === "referendum") return renderReferendum(sec);
  let items = sec.items;
  if (sec.id === "mayor") items = [...items].sort((x, y) => (y.name === "宜蘭縣") - (x.name === "宜蘭縣"));
  const label = (it) => sec.id === "yilan-council"
    ? `宜蘭縣議員 ${it.name}${/平地原住民/.test(it.title) ? "（平地原住民）" : /山地原住民/.test(it.title) ? "（山地原住民）" : ""}`
    : sec.id === "yilan-city-reps" ? `宜蘭市民代表 ${it.name}`
    : sec.id === "yilan-city-village" ? `宜蘭市 ${it.name}`
    : sec.id === "mayor" ? `${it.name}長`
    : it.name;
  const wide = sec.id === "yilan-council" || sec.id === "yilan-city-reps" ? " wide" : "";
  return `<div class="grid${wide}">${items.map((it) => candCard(it, label(it), sec.id === "mayor" ? it.name : null)).join("")}</div>` + partyPie(sec);
}

function applyFilter() {
  const q = state.filter.trim();
  document.querySelectorAll("#grid-host .card:not(.pie-card)").forEach((c) => {
    c.style.display = !q || (c.dataset.search || "").includes(q) ? "" : "none";
  });
}

function render() {
  const d = state.data;
  if (!d || !d.sections || !d.sections.length) { $("#main").innerHTML = `<div class="empty">資料載入中…</div>`; return; }
  const tabs = $("#tabs");
  const tabList = [...d.sections.map((s) => ({id: s.id, name: s.name})), {id: "compare", name: "兩屆交叉分析"}];
  if (!state.tab || !tabList.some((s) => s.id === state.tab)) state.tab = tabList[0].id;
  tabs.innerHTML = tabList.map((s) => `<button role="tab" aria-selected="${s.id === state.tab}" data-id="${s.id}">${esc(s.name)}</button>`).join("");
  if (state.tab === "compare") {
    // 交叉分析是開完票後的固定資料，不需要每 5 秒重畫
    if (($("#grid-host") || {}).dataset?.tab !== "compare") {
      $("#main").innerHTML = `<div id="grid-host" data-tab="compare"></div>`;
      window.renderCompare($("#grid-host"));
    }
    return;
  }
  const sec = d.sections.find((s) => s.id === state.tab);
  let host = $("#grid-host");
  if (!host || host.dataset.tab !== sec.id) {
    const searchable = ["yilan-city-village", "yilan-council", "yilan-city-reps", "mayor"].includes(sec.id);
    $("#main").innerHTML = (searchable ? `<div class="toolbar"><input id="q" type="search" placeholder="搜尋地名或候選人" value="${esc(state.filter)}"><span>依得票數排序；有底色標記者為目前得票在應選名額內</span></div>` : "") + `<div id="grid-host" data-tab="${sec.id}"></div>`;
    host = $("#grid-host");
    const q = $("#q");
    if (q) q.addEventListener("input", () => { state.filter = q.value; applyFilter(); });
  }
  host.innerHTML = renderSection(sec);
  applyFilter();
}

function renderStatus() {
  const el = $("#status");
  const d = state.data;
  if (!d) { el.textContent = state.lastErr ? `無法讀取資料：${state.lastErr}` : "載入中…"; return; }
  const gen = d.generated_at ? new Date(d.generated_at) : null;
  const age = gen ? Math.max(0, Math.round((Date.now() - gen) / 1000)) : null;
  const cec = (d.sections.flatMap((s) => s.items).map((i) => i.cec_updated).filter(Boolean).sort().pop()) || "-";
  el.className = "status" + (state.lastErr ? " err" : "");
  el.innerHTML = `<span class="dot"></span>${d.mode === "local" ? "本機即時版" : "公開版"}・抓取時間 ${gen ? gen.toLocaleTimeString("zh-TW", {hour12: false}) : "-"}（${age}秒前）・中選會資料時間 ${esc(cec)}${state.lastErr ? `・讀取失敗：${esc(state.lastErr)}` : ""}`;
  $("#mode-note").textContent = d.mode === "local"
    ? "本機即時版：本機程式每 5 秒向中選會抓取一次。"
    : "公開版：由 GitHub Actions 定時向中選會抓取後發布，網頁每 5 秒檢查是否有新資料，因此可能比中選會晚約 1～5 分鐘。";
}

async function poll() {
  try {
    const r = await fetch(`data.json?t=${Date.now()}`, {cache: "no-store"});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    checkVersion(d);
    if (d.sections && d.sections.length) {
      const isNew = !state.data || d.generated_at !== state.data.generated_at;
      state.data = d;
      state.lastErr = null;
      if (isNew) render();
    }
  } catch (e) {
    state.lastErr = e.message;
  }
  renderStatus();
}

$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  state.tab = b.dataset.id;
  state.filter = "";
  history.replaceState(null, "", "#" + state.tab);
  render();
});
poll();
setInterval(poll, POLL_MS);
setInterval(renderStatus, 1000);
