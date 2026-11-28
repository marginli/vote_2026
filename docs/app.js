"use strict";
const POLL_MS = 5000;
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
    iParty = col(/政黨/), iWin = col(/當選/);
  return t.rows.map((r) => ({
    no: r[iNo], name: r[iName], sex: r[iSex], votes: num(r[iV]), pct: num(r[iP]), party: r[iParty] || "",
    elected: iWin >= 0 && /當選|\*|★|elected/i.test(r[iWin] || ""),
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
    if (c.elected) badge = `<span class="badge win">當選</span>`;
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
  return main + `<div class="sub">各縣市（點縣市名稱可看中選會原始頁面）</div><div class="table-wrap"><table class="list"><thead><tr><th>縣市</th><th>已送/總所</th><th>同意</th><th>不同意</th><th>同意率</th><th class="hide-sm"></th><th>投票率</th></tr></thead><tbody>${rows}</tbody></table></div>`;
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
  return `<div class="grid${wide}">${items.map((it) => candCard(it, label(it), sec.id === "mayor" ? it.name : null)).join("")}</div>`;
}

function applyFilter() {
  const q = state.filter.trim();
  document.querySelectorAll("#grid-host .card").forEach((c) => {
    c.style.display = !q || (c.dataset.search || "").includes(q) ? "" : "none";
  });
}

function render() {
  const d = state.data;
  if (!d || !d.sections || !d.sections.length) { $("#main").innerHTML = `<div class="empty">資料載入中…</div>`; return; }
  const tabs = $("#tabs");
  if (!state.tab || !d.sections.some((s) => s.id === state.tab)) state.tab = d.sections[0].id;
  tabs.innerHTML = d.sections.map((s) => `<button role="tab" aria-selected="${s.id === state.tab}" data-id="${s.id}">${esc(s.name)}</button>`).join("");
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
