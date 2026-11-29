"use strict";
// 「兩屆交叉分析」頁籤：讀 compare.json（由 compare.py 產生），本屆 2026 vs 上屆 2022。
(function () {
  const GROUPS = ["民進黨", "國民黨", "民眾黨", "無黨籍", "其他"];
  const GCOLOR = {"民進黨": "var(--dpp)", "國民黨": "var(--kmt)", "民眾黨": "var(--tpp)", "無黨籍": "var(--ind)", "其他": "var(--other)"};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmt = (n) => Math.round(n || 0).toLocaleString("zh-TW");
  const pct = (n) => (n == null || isNaN(n) ? "-" : Number(n).toFixed(2) + "%");
  const share = (s, g) => { const t = Object.values(s || {}).reduce((a, b) => a + b, 0); return t ? (100 * (s[g] || 0)) / t : 0; };
  const dot = (g) => `<i class="gdot" style="background:${GCOLOR[g] || GCOLOR["其他"]}"></i>`;
  const who = (w) => w ? `${dot(w.group)}${esc(w.name)}<small>${esc(w.group)}・${pct(w.pct)}</small>` : "-";
  let cache = null;

  // 增減：文字用一般字色，旁邊的小長條表示方向與大小（以 ±20 個百分點為滿格）
  function delta(d, color = "var(--accent)", unit = "") {
    if (d == null || isNaN(d)) return "-";
    const w = Math.min(50, (Math.abs(d) / 20) * 50);
    const bar = `<span class="dbar"><i style="${d >= 0 ? "left:50%" : `left:${50 - w}%`};width:${w}%;background:${color}"></i></span>`;
    return `<span class="delta">${d > 0 ? "+" : ""}${d.toFixed(2)}${unit}</span>${bar}`;
  }
  const table = (head, rows, cls = "") => `<div class="table-wrap"><table class="list cmp ${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  const tile = (label, value, sub = "") => `<div class="tile"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const seatsStr = (s) => GROUPS.filter((g) => s && s[g]).map((g) => `${dot(g)}${g} ${s[g]}`).join("　") || "-";

  function seatCompare(t) {
    return table(["政黨", "2022 席次", "2026 席次", "增減", "2022 得票率", "2026 得票率", "得票率增減（百分點）"],
      GROUPS.filter((g) => t["2022"].seats[g] || t["2026"].seats[g] || t["2022"].votes[g] || t["2026"].votes[g]).map((g) => {
        const s2 = t["2022"].seats[g] || 0, s6 = t["2026"].seats[g] || 0, v2 = share(t["2022"].votes, g), v6 = share(t["2026"].votes, g);
        return `<tr><td>${dot(g)}${g}</td><td>${s2}</td><td>${s6}</td><td>${s6 - s2 > 0 ? "+" : ""}${s6 - s2}</td><td>${pct(v2)}</td><td>${pct(v6)}</td><td>${delta(v6 - v2, GCOLOR[g])}</td></tr>`;
      }));
  }
  function districtSeats(list) {
    return table(["選區", "應選 2022→2026", "2022 當選席次", "2026 當選席次"], list.map((r) =>
      `<tr><td>${esc(r.area)}</td><td>${r.seats2022}→${r.seats}${r.seats2022 !== r.seats ? ' <span class="badge gray">名額調整</span>' : ""}</td><td class="l">${seatsStr(r["2022"].seats)}</td><td class="l">${seatsStr(r["2026"].seats)}</td></tr>`));
  }

  function mayorsSection(d) {
    const m = d.mayors;
    const seats = (y) => m.reduce((a, x) => { const w = x["w" + y]; if (w) a[w.group] = (a[w.group] || 0) + 1; return a; }, {});
    const s2 = seats("2022"), s6 = seats("2026");
    const flips = m.filter((x) => x.flip), same = m.filter((x) => x.same_person);
    const tiles = GROUPS.filter((g) => s2[g] || s6[g]).map((g) => tile(`${dot(g)}${g} 縣市長`, `${s2[g] || 0} → ${s6[g] || 0}`, `${(s6[g] || 0) - (s2[g] || 0) >= 0 ? "+" : ""}${(s6[g] || 0) - (s2[g] || 0)} 席`)).join("")
      + tile("政黨輪替", `${flips.length} 縣市`, flips.map((x) => x.county).join("、")) + tile("同一人連任", `${same.length} 位`);
    const ns = d.mayor_national_share;
    const natRows = GROUPS.filter((g) => ns["2022"][g] || ns["2026"][g]).map((g) => {
      const a = share(ns["2022"], g), b = share(ns["2026"], g);
      return `<tr><td>${dot(g)}${g}</td><td>${fmt(ns["2022"][g])}</td><td>${pct(a)}</td><td>${fmt(ns["2026"][g])}</td><td>${pct(b)}</td><td>${delta(b - a, GCOLOR[g])}</td></tr>`;
    });
    const rows = m.map((x) => {
      const res = x.flip ? '<span class="badge win">政黨輪替</span>'
        : x.party_changed_same_person ? '<span class="badge gray">同一人連任（黨籍改變）</span>'
        : x.same_person ? "連任" : "同黨接棒";
      const dd = share(x.share2026, "民進黨") - share(x.share2022, "民進黨"), dk = share(x.share2026, "國民黨") - share(x.share2022, "國民黨");
      const t2 = x.turnout2022 && x.turnout2022.turnout, t6 = x.turnout2026 && x.turnout2026.turnout;
      return `<tr><td><a href="${esc(x.src2026)}" target="_blank" rel="noopener">${esc(x.county)}</a>${x.note ? `<small class="note">${esc(x.note)}</small>` : ""}</td>
        <td class="l">${who(x.w2022)}</td><td class="l">${who(x.w2026)}</td><td>${res}</td>
        <td>${delta(dd, "var(--dpp)")}</td><td>${delta(dk, "var(--kmt)")}</td><td>${pct(t2)}→${pct(t6)}</td><td>${delta(t6 - t2)}</td></tr>`;
    });
    return `<section class="card cmp-sec" id="cmp-mayor"><h2>22 縣市長：政黨輪替與得票率</h2>
      <div class="tiles">${tiles}</div>
      <h3>全國 22 縣市長合計政黨得票</h3>
      ${table(["政黨", "2022 票數", "2022 得票率", "2026 票數", "2026 得票率", "增減（百分點）"], natRows)}
      <h3>各縣市</h3>
      <div class="sub">「政黨輪替」指換了不同政黨的人當選。苗栗、新竹市是同一人連任，只是黨籍改變（苗栗鍾東錦 2022 年以無黨籍當選，現為國民黨；新竹市高虹安 2022 年以民眾黨當選，現為無黨籍）。得票率增減是本屆減上屆，單位為百分點。</div>
      ${table(["縣市", "2022 當選", "2026 當選", "結果", "民進黨得票率增減", "國民黨得票率增減", "投票率 2022→2026", "投票率增減"], rows, "wide")}
    </section>`;
  }

  function yilanTownsSection(d) {
    const t = d.yilan_towns;
    const flipped = t.filter((x) => x.lead2022 !== x.lead2026);
    const rows = t.map((x) => {
      const d2 = share(x.share2022, "民進黨"), d6 = share(x.share2026, "民進黨"), k2 = share(x.share2022, "國民黨"), k6 = share(x.share2026, "國民黨");
      const t2 = x.turnout2022 && x.turnout2022.turnout, t6 = x.turnout2026 && x.turnout2026.turnout;
      return `<tr><td>${esc(x.town)}</td><td>${pct(d2)}→${pct(d6)}</td><td>${delta(d6 - d2, "var(--dpp)")}</td><td>${pct(k2)}→${pct(k6)}</td><td>${delta(k6 - k2, "var(--kmt)")}</td>
        <td class="l">${dot(x.lead2022)}${esc(x.lead2022)} → ${dot(x.lead2026)}${esc(x.lead2026)}${x.lead2022 !== x.lead2026 ? ' <span class="badge win">翻轉</span>' : ""}</td><td>${pct(t2)}→${pct(t6)}</td></tr>`;
    });
    return `<section class="card cmp-sec" id="cmp-yilan-towns"><h2>宜蘭縣長：12 鄉鎮市</h2>
      <div class="tiles">${tile("領先政黨翻轉", `${flipped.length} / 12 鄉鎮市`, flipped.map((x) => x.town).join("、"))}</div>
      <div class="sub">2022：林姿妙（國民黨）vs 江聰淵（民進黨）；2026：吳宗憲（國民黨）vs 林國漳（民進黨）。各鄉鎮市的政黨得票率為該黨候選人得票除以全部候選人得票。</div>
      ${table(["鄉鎮市", "民進黨得票率", "增減", "國民黨得票率", "增減", "領先政黨", "投票率"], rows, "wide")}
    </section>`;
  }

  function councilSection(d) {
    return `<section class="card cmp-sec" id="cmp-council"><h2>宜蘭縣議員：13 選區（共 34 席）</h2>
      <h3>全縣政黨席次與得票率</h3>${seatCompare(d.yilan_council.total)}
      <h3>各選區當選席次</h3>
      <div class="sub">兩屆選區範圍相同；本屆第 3 選區（礁溪）由 2 席增為 3 席、第 10 選區（蘇澳、南澳）由 3 席減為 2 席。</div>
      ${districtSeats(d.yilan_council.districts)}</section>`;
  }

  function cityMayorRepsSection(d) {
    const c = d.yilan_city_mayor;
    const cands = (r) => r.candidates.map((x) => `<tr><td class="l">${dot(x.group)}${esc(x.name)}${x.elected ? ' <span class="badge win">當選</span>' : ""}</td><td>${esc(x.group)}</td><td>${fmt(x.votes)}</td><td>${pct(x.pct)}</td></tr>`);
    return `<section class="card cmp-sec" id="cmp-city"><h2>宜蘭市長與宜蘭市民代表</h2>
      <div class="tiles">${tile("2022 宜蘭市長", who(c.w2022))}${tile("2026 宜蘭市長", who(c.w2026))}</div>
      <div class="two-col"><div><h3>2022 宜蘭市長</h3>${table(["候選人", "政黨", "票數", "得票率"], cands(c["2022"]))}</div>
      <div><h3>2026 宜蘭市長</h3>${table(["候選人", "政黨", "票數", "得票率"], cands(c["2026"]))}</div></div>
      <h3>宜蘭市民代表：政黨席次與得票率（4 選區合計）</h3>${seatCompare(d.yilan_city_reps.total)}
      <h3>各選區</h3>${districtSeats(d.yilan_city_reps.districts)}</section>`;
  }

  function villageSection(d) {
    const v = d.yilan_city_villages;
    const cnt = (s) => v.filter((x) => x.status === s).length;
    const rows = v.map((x) => `<tr><td>${esc(x.village)}</td><td class="l">${who(x.w2022)}</td><td class="l">${who(x.w2026)}</td>
      <td>${x.status === "連任" ? "連任" : x.status === "現任落選" ? '<span class="badge win">現任落選</span>' : '<span class="badge gray">現任未參選</span>'}</td><td>${x.n2022}→${x.n2026}</td></tr>`);
    return `<section class="card cmp-sec" id="cmp-village"><h2>宜蘭市 38 位里長</h2>
      <div class="tiles">${tile("現任連任", `${cnt("連任")} 里`)}${tile("現任落選", `${cnt("現任落選")} 里`)}${tile("現任未參選", `${cnt("現任未參選")} 里`)}</div>
      <div class="sub">「現任」指 2022 年當選的里長；依同里、同姓名比對。</div>
      ${table(["里", "2022 當選", "2026 當選", "結果", "候選人數"], rows, "wide")}</section>`;
  }

  function repeatsSection(d) {
    const races = [...new Set(d.repeats.map((r) => r.race))];
    const rows = d.repeats.map((r) => {
      const res = r.elected22 && r.elected26 ? "兩屆都當選" : !r.elected22 && r.elected26 ? '<span class="badge win">再挑戰當選</span>' : r.elected22 && !r.elected26 ? '<span class="badge gray">連任失敗</span>' : "兩屆都未當選";
      const party = r.party22 === r.party26 ? esc(r.party26) : `${esc(r.party22)} → ${esc(r.party26)}`;
      return `<tr data-race="${esc(r.race)}"><td>${esc(r.race)}</td><td>${esc(r.area)}</td><td class="l">${esc(r.name)}<small>${party}</small></td>
        <td>${fmt(r.votes22)}<small>${pct(r.pct22)}</small></td><td>${fmt(r.votes26)}<small>${pct(r.pct26)}</small></td>
        <td>${r.votes26 - r.votes22 >= 0 ? "+" : ""}${fmt(r.votes26 - r.votes22)}</td><td>${delta(r.pct26 - r.pct22)}</td><td>${res}</td></tr>`;
    });
    return `<section class="card cmp-sec" id="cmp-repeat"><h2>兩屆都參選的候選人（${d.repeats.length} 人）</h2>
      <div class="sub">同一種選舉、同一選區、同姓名者視為同一人。改選其他選舉或改到其他選區參選的人不在此表。</div>
      <div class="toolbar"><select id="race-filter"><option value="">全部選舉</option>${races.map((r) => `<option>${esc(r)}</option>`).join("")}</select></div>
      ${table(["選舉", "選區", "姓名（黨籍）", "2022 票數", "2026 票數", "票數增減", "得票率增減（百分點）", "結果"], rows, "wide")}</section>`;
  }

  function referendumSection(d) {
    const r = d.referendum;
    const rows = r.rows.map((x) => {
      const a = x.r2025 || {}, b = x.r2026 || {};
      return `<tr${x.area === "全國" ? ' class="hl"' : ""}><td>${esc(x.area)}</td><td>${pct(a.agree_pct)}→${pct(b.agree_pct)}</td><td>${delta(b.agree_pct - a.agree_pct, "var(--agree)")}</td>
        <td>${pct(a.turnout)}→${pct(b.turnout)}</td><td>${pct(a.agree_to_votable)}→${pct(b.agree_to_votable)}</td></tr>`;
    });
    return `<section class="card cmp-sec" id="cmp-ref"><h2>公投：2025 核三公投 vs 2026 第 22 案</h2>
      <div class="sub">兩案題目不同，只能比較同意率與投票率的走向：<br>2025：${esc(r.topic2025)}<br>2026：${esc(r.topic2026)}<br>
      2025 年的公投單獨舉行，2026 年與地方選舉同日舉行，所以投票率差很多。通過門檻：同意票多於不同意票，且有效同意票達投票權人總數 1/4（25%）。</div>
      ${table(["地區", "同意率（同意÷有效票）", "增減", "投票率", "有效同意票÷投票權人"], rows, "wide")}</section>`;
  }

  function render(d) {
    const src = d.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join("<br>");
    const nav = [["cmp-mayor", "縣市長"], ["cmp-yilan-towns", "宜蘭 12 鄉鎮"], ["cmp-council", "宜蘭縣議員"], ["cmp-city", "宜蘭市長・代表"],
      ["cmp-village", "宜蘭市里長"], ["cmp-repeat", "兩屆都參選"], ["cmp-ref", "公投"]].map(([id, n]) => `<a href="#" data-jump="${id}">${n}</a>`).join("");
    return `<section class="card cmp-head"><h2>本屆（2026）與上屆（2022）交叉分析</h2>
      <div class="sub">全部使用中選會官方資料（2026 為最終開票結果）：<br>${src}<br>本頁數字由 compare.py 計算，產生時間 ${esc(d.generated_at)}。</div>
      <nav class="cmp-nav">${nav}</nav></section>`
      + mayorsSection(d) + yilanTownsSection(d) + councilSection(d) + cityMayorRepsSection(d) + villageSection(d) + repeatsSection(d) + referendumSection(d);
  }

  window.renderCompare = async function (host) {
    host.innerHTML = '<div class="empty">載入交叉分析資料…</div>';
    try {
      if (!cache) {
        const r = await fetch(`compare.json?t=${Date.now()}`, {cache: "no-store"});
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        cache = await r.json();
      }
      host.innerHTML = render(cache);
      host.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
        e.preventDefault();
        document.getElementById(a.dataset.jump).scrollIntoView({behavior: "smooth", block: "start"});
      }));
      const sel = host.querySelector("#race-filter");
      if (sel) sel.addEventListener("change", () => host.querySelectorAll("#cmp-repeat tbody tr").forEach((tr) => {
        tr.style.display = !sel.value || tr.dataset.race === sel.value ? "" : "none";
      }));
    } catch (e) {
      host.innerHTML = `<div class="empty">交叉分析資料讀取失敗：${esc(e.message)}</div>`;
    }
  };
})();
