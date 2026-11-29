#!/usr/bin/env python3
"""本屆（2026）與上屆（2022）交叉分析：產生 docs/compare.json。

資料來源（全部是中央選舉委員會官方資料）：
  - 2026：中選會「115年選舉計票資訊查詢網站」https://vote.cec.gov.tw/
  - 2022：中選會選舉資料庫開放資料 https://data.cec.gov.tw/選舉資料庫/votedata.zip
          （voteData/2022-111年地方公職人員選舉、2022年_嘉義市長重行選舉）
  - 2025 公投第21案：中選會選舉資料庫 https://db.cec.gov.tw/

用法：
    curl -LO "https://data.cec.gov.tw/選舉資料庫/votedata.zip" && unzip votedata.zip -d cec
    python3 compare.py --cec2022 "cec/votedata/votedata/voteData/2022-111年地方公職人員選舉" \
                       --chiayi "cec/votedata/votedata/2022年_嘉義市長重行選舉" --out docs/compare.json
"""
import argparse
import csv
import json
import os
import urllib.request
from datetime import datetime

from scraper import COUNTIES, LOCAL, REF, TW, UA, YILAN, YILAN_CITY, YILAN_CITY_VILLAGES, Fetcher, code, write_json

YILAN_TOWNS = [("010", "宜蘭市"), ("020", "羅東鎮"), ("030", "蘇澳鎮"), ("040", "頭城鎮"), ("050", "礁溪鄉"),
               ("060", "壯圍鄉"), ("070", "員山鄉"), ("080", "冬山鄉"), ("090", "五結鄉"), ("100", "三星鄉"),
               ("110", "大同鄉"), ("120", "南澳鄉")]
# 中選會 2022 開票檔用自造字（Unicode 私用區 U+E000–U+F8FF）表示部分罕用字，一般字型顯示不出來。
# 本分析用到的 2022 候選人中只有這一位受影響；其餘以「□」顯示，若出現在輸出中會印出警告。
NAME_FIX = {
    "江\ue018淵": "江聰淵",  # 2022 宜蘭縣長民進黨候選人
}


def clean_name(name):
    name = NAME_FIX.get(name, name)
    if any(0xE000 <= ord(ch) <= 0xF8FF for ch in name):
        name = "".join("□" if 0xE000 <= ord(ch) <= 0xF8FF else ch for ch in name)
    return name


REF2025_THEME = "67e0b4764145bc1edb0eb02f11b383ff"  # 全國性公民投票第21案（2025-08-23，核三）
DB = "https://db.cec.gov.tw/static/referendums/data/"


def group(party):
    """政黨分組：主要政黨各自一組，其餘歸「其他」。"""
    p = party or ""
    for k, v in (("民主進步黨", "民進黨"), ("中國國民黨", "國民黨"), ("台灣民眾黨", "民眾黨")):
        if k in p:
            return v
    if not p or p == "無" or "無黨籍" in p:
        return "無黨籍"
    return "其他"


def num(s):
    s = str(s or "").replace(",", "").replace("%", "").strip()
    try:
        return float(s) if "." in s else int(s)
    except ValueError:
        return 0


# ---------------------------------------------------------------- 2022：中選會選舉資料庫 CSV
class Cec2022:
    """讀一種選舉（例如 C1 縣市長）的 elcand / elctks / elprof / elpaty。

    中選會的 prv/city 子資料夾有時內容與名稱相反，所以把同一種選舉的所有子資料夾合併讀取。
    鍵值 = (省市, 縣市, 選區, 鄉鎮, 村里)，投票所 0000 代表該層級的合計。
    """

    def __init__(self, root, kind):
        base = os.path.join(root, kind)
        dirs = [os.path.join(base, d) for d in sorted(os.listdir(base)) if os.path.isdir(os.path.join(base, d))] or [base]
        self.cand, self.tks, self.prof = {}, {}, {}
        for d in dirs:
            party = {r[0]: r[1] for r in self._rows(d, "elpaty.csv")}
            for r in self._rows(d, "elcand.csv"):
                key = tuple(r[:5])
                self.cand.setdefault(key, []).append({
                    "no": r[5].strip(), "name": clean_name(r[6].strip()), "party": party.get(r[7].strip(), r[7].strip()),
                    "incumbent": r[13].strip() == "Y", "elected": r[14].strip() == "*"})
            for r in self._rows(d, "elctks.csv"):
                if r[5] == "0000":
                    self.tks.setdefault(tuple(r[:5]), {})[r[6].strip()] = int(r[7])
            for r in self._rows(d, "elprof.csv"):
                if r[5] == "0000":
                    self.prof[tuple(r[:5])] = {"valid": int(r[6]), "invalid": int(r[7]), "votes": int(r[8]),
                                               "electors": int(r[9]), "turnout": float(r[18])}

    @staticmethod
    def _rows(d, name):
        p = os.path.join(d, name)
        if not os.path.exists(p):
            return []
        with open(p, encoding="utf-8-sig") as fh:
            return [r for r in csv.reader(fh) if r]

    def result(self, cand_key, tks_key=None):
        """候選人清單（含票數）＋投票概況。cand_key 是候選人登記的層級，tks_key 是要看票數的層級。"""
        tks = self.tks.get(tks_key or cand_key, {})
        cands = [dict(c, votes=tks.get(c["no"], 0)) for c in self.cand.get(cand_key, [])]
        return finish(cands, self.prof.get(tks_key or cand_key))


def finish(cands, prof=None):
    total = sum(c["votes"] for c in cands) or 1
    for c in cands:
        c["pct"] = round(100 * c["votes"] / total, 2)
        c["group"] = group(c["party"])
    cands.sort(key=lambda c: -c["votes"])
    return {"candidates": cands, "profile": prof}


def chiayi_2022(path):
    """嘉義市長 2022-12-18 重行選舉（因候選人死亡延期），中選會資料是逐投票所，需自行加總。"""
    with open(os.path.join(path, "cand.csv"), encoding="utf-8-sig") as fh:
        cand = [r for r in csv.reader(fh)][1:]
    with open(os.path.join(path, "prof.csv"), encoding="utf-8-sig") as fh:
        rows = [r for r in csv.reader(fh)][1:]
    n = len(cand)
    votes = [sum(num(r[3 + i]) for r in rows) for i in range(n)]
    valid, invalid = sum(num(r[3 + n]) for r in rows), sum(num(r[4 + n]) for r in rows)
    vote_c, electors = sum(num(r[5 + n]) for r in rows), sum(num(r[9 + n]) for r in rows)
    cands = [{"no": c[0], "name": c[1], "party": "無黨籍及未經政黨推薦" if c[2] == "無" else c[2],
              "votes": v, "incumbent": False, "elected": False} for c, v in zip(cand, votes)]
    res = finish(cands, {"valid": valid, "invalid": invalid, "votes": vote_c, "electors": electors,
                         "turnout": round(100 * vote_c / electors, 2)})
    res["candidates"][0]["elected"] = True
    res["note"] = "2022 年嘉義市長因候選人過世，延至 2022-12-18 重行選舉"
    return res


# ---------------------------------------------------------------- 2026：中選會計票網站
def result_2026(page):
    t = (page.get("tables") or [{}])[0]
    h = t.get("headers", [])
    ix = lambda key: next((i for i, x in enumerate(h) if key in x), None)
    i_no, i_name, i_v, i_p, i_mark = ix("號次"), ix("姓名"), ix("得票數"), ix("政黨"), ix("註記")
    cands = [{"no": r[i_no], "name": r[i_name], "party": r[i_p], "votes": num(r[i_v]),
              # 中選會註記：◎ 當選、● 婦女應當選、- 排擠、? 同票待抽籤、＜ 未達最低當選票數
              "elected": i_mark is not None and any(m in r[i_mark] for m in "◎●"),
              "mark": r[i_mark] if i_mark is not None else ""} for r in t.get("rows", [])]
    return finish(cands)


def turnout_2026(page):
    """SC 選舉概況頁：第一列是總計，其餘是各鄉鎮市區。"""
    t = (page.get("tables") or [{}])[0]
    h = t.get("headers", [])
    ix = lambda key: next(i for i, x in enumerate(h) if key in x)
    out = {}
    for r in t.get("rows", []):
        out[r[ix("行政區")]] = {"electors": num(r[ix("選舉人數")]), "votes": num(r[ix("投票數")]),
                              "valid": num(r[ix("有效票數")]), "invalid": num(r[ix("無效票數")]),
                              "turnout": num(r[ix("投票率")])}
    return out


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


# ---------------------------------------------------------------- 分析
def party_shares(res):
    s = {}
    for c in res["candidates"]:
        s[c["group"]] = s.get(c["group"], 0) + c["votes"]
    return s


def winner(res):
    w = next((c for c in res["candidates"] if c["elected"]), None)
    return {"name": w["name"], "party": w["party"], "group": w["group"], "votes": w["votes"], "pct": w["pct"]} if w else None


def repeats(race, area, r22, r26):
    """兩屆都參選的同一人（同選區、同姓名）。"""
    old = {c["name"]: c for c in r22["candidates"]}
    out = []
    for c in r26["candidates"]:
        o = old.get(c["name"])
        if o:
            out.append({"race": race, "area": area, "name": c["name"],
                        "party22": o["party"], "party26": c["party"],
                        "votes22": o["votes"], "votes26": c["votes"], "pct22": o["pct"], "pct26": c["pct"],
                        "elected22": o["elected"], "elected26": c["elected"], "incumbent": o["elected"]})
    return out


def seat_table(units):
    """多席次選區（議員、代表）：各選區各政黨席次與得票。"""
    rows, tot = [], {"2022": {"seats": {}, "votes": {}}, "2026": {"seats": {}, "votes": {}}}
    for u in units:
        row = {"area": u["area"], "seats": u["seats"],
               "seats2022": sum(1 for c in u["2022"]["candidates"] if c["elected"])}
        for y in ("2022", "2026"):
            seats, votes = {}, party_shares(u[y])
            for c in u[y]["candidates"]:
                if c["elected"]:
                    seats[c["group"]] = seats.get(c["group"], 0) + 1
            row[y] = {"seats": seats, "votes": votes}
            for k, v in seats.items():
                tot[y]["seats"][k] = tot[y]["seats"].get(k, 0) + v
            for k, v in votes.items():
                tot[y]["votes"][k] = tot[y]["votes"].get(k, 0) + v
        rows.append(row)
    return {"districts": rows, "total": tot}


def build(cec2022, chiayi):
    f = Fetcher()
    get = lambda url: f.fetch(url)[0] or {}
    C1 = Cec2022(cec2022, "C1")
    out = {"generated_at": datetime.now(TW).isoformat(timespec="seconds"), "repeats": []}

    # 1. 22 縣市長：政黨輪替、得票率、投票率
    mayors, nat = [], {"2022": {}, "2026": {}}
    for c, name in COUNTIES:
        key = (c[:2], c[2:], "00", "000", "0000")
        r22 = chiayi_2022(chiayi) if name == "嘉義市" else C1.result(key)
        r26 = result_2026(get(f"{LOCAL}TC/{code(c)}.html"))
        sc = turnout_2026(get(f"{LOCAL}SC/{code(c)}.html"))
        r26["profile"] = sc.get("總計")
        w22, w26 = winner(r22), winner(r26)
        for y, r in (("2022", r22), ("2026", r26)):
            for k, v in party_shares(r).items():
                nat[y][k] = nat[y].get(k, 0) + v
        mayors.append({"code": c, "county": name, "w2022": w22, "w2026": w26,
                       # 政黨輪替：換了不同的人、而且是不同政黨；同一人連任但黨籍改變另外標示
                       "flip": bool(w22 and w26 and w22["group"] != w26["group"] and w22["name"] != w26["name"]),
                       "same_person": bool(w22 and w26 and w22["name"] == w26["name"]),
                       "party_changed_same_person": bool(w22 and w26 and w22["name"] == w26["name"] and w22["group"] != w26["group"]),
                       "share2022": party_shares(r22), "share2026": party_shares(r26),
                       "turnout2022": r22["profile"], "turnout2026": r26["profile"], "note": r22.get("note"),
                       "src2026": f"{LOCAL}TC/{code(c)}.html"})
        out["repeats"] += repeats("縣市長", name, r22, r26)
    out["mayors"] = mayors
    out["mayor_national_share"] = nat

    # 2. 宜蘭縣長：12 鄉鎮市
    sc_yl = turnout_2026(get(f"{LOCAL}SC/{code(YILAN)}.html"))
    towns = []
    for d, tname in YILAN_TOWNS:
        r22 = C1.result(("10", "002", "00", "000", "0000"), ("10", "002", "00", d, "0000"))
        r26 = result_2026(get(f"{LOCAL}TC/{code(YILAN, d=d)}.html"))
        towns.append({"town": tname, "share2022": party_shares(r22), "share2026": party_shares(r26),
                      "lead2022": r22["candidates"][0]["group"] if r22["candidates"] else None,
                      "lead2026": r26["candidates"][0]["group"] if r26["candidates"] else None,
                      "turnout2022": C1.prof.get(("10", "002", "00", d, "0000")), "turnout2026": sc_yl.get(tname)})
    out["yilan_towns"] = towns

    # 3. 宜蘭縣議員 13 選區
    units = []
    for y in range(1, 14):
        kind, prefix = ("T1", "T1") if y <= 10 else (("T2", "T2") if y == 11 else ("T3", "T3"))
        db = Cec2022(cec2022, kind)
        key = ("10", "002", f"{y:02d}", "000", "0000")
        r22, r26 = db.result(key), result_2026(get(f"{LOCAL}{prefix}/{code(YILAN, y=f'{y:02d}')}.html"))
        label = f"第{y}選區" + ("（平地原住民）" if y == 11 else "（山地原住民）" if y >= 12 else "")
        units.append({"area": label, "seats": sum(1 for c in r26["candidates"] if c["elected"]), "2022": r22, "2026": r26})
        out["repeats"] += repeats("宜蘭縣議員", label, r22, r26)
    out["yilan_council"] = seat_table(units)

    # 4. 宜蘭市長
    D1 = Cec2022(cec2022, "D1")
    r22 = D1.result(("10", "002", "00", YILAN_CITY, "0000"))
    r26 = result_2026(get(f"{LOCAL}TD/{code(YILAN, d=YILAN_CITY)}.html"))
    out["yilan_city_mayor"] = {"2022": r22, "2026": r26, "w2022": winner(r22), "w2026": winner(r26)}
    out["repeats"] += repeats("宜蘭市長", "宜蘭市", r22, r26)

    # 5. 宜蘭市民代表 4 選區
    R1 = Cec2022(cec2022, "R1")
    units = []
    for y in range(1, 5):
        r22 = R1.result(("10", "002", f"{y:02d}", YILAN_CITY, "0000"))
        r26 = result_2026(get(f"{LOCAL}T4/{code(YILAN, y=f'{y:02d}', d=YILAN_CITY)}.html"))
        units.append({"area": f"第{y}選區", "seats": sum(1 for c in r26["candidates"] if c["elected"]), "2022": r22, "2026": r26})
        out["repeats"] += repeats("宜蘭市民代表", f"第{y}選區", r22, r26)
    out["yilan_city_reps"] = seat_table(units)

    # 6. 宜蘭市 38 里長
    V1 = Cec2022(cec2022, "V1")
    villages = []
    for v, vname in YILAN_CITY_VILLAGES:
        r22 = V1.result(("10", "002", "00", YILAN_CITY, "0" + v))
        r26 = result_2026(get(f"{LOCAL}TV/{code(YILAN, d=YILAN_CITY, v=v)}.html"))
        w22, w26 = winner(r22), winner(r26)
        names26 = {c["name"] for c in r26["candidates"]}
        status = ("連任" if w22 and w26 and w22["name"] == w26["name"]
                  else "現任落選" if w22 and w22["name"] in names26
                  else "現任未參選")
        villages.append({"village": vname, "w2022": w22, "w2026": w26, "status": status,
                         "n2022": len(r22["candidates"]), "n2026": len(r26["candidates"])})
        out["repeats"] += repeats("宜蘭市里長", vname, r22, r26)
    out["yilan_city_villages"] = villages

    # 7. 公投：2025 第21案（核三） vs 2026 第22案（核電）
    t25 = get_json(f"{DB}tickets/N/{REF2025_THEME}/C/00_000_00_000_0000.json")["00_000_00_000_0000"]
    p25 = {r["area_name"]: r for r in get_json(f"{DB}profiles/N/{REF2025_THEME}/C/00_000_00_000_0000.json")["00_000_00_000_0000"]}
    n25 = get_json(f"{DB}profiles/N/{REF2025_THEME}/N/00_000_00_000_0000.json")["00_000_00_000_0000"][0]
    ref = []
    for area, c in [("全國", None)] + [(n, c) for c, n in COUNTIES]:
        page = get(f"{REF}F1/{code(c) if c else code()}.html")
        x = {}
        for t in page.get("tables", []):
            for i, h in enumerate(t.get("headers", [])):
                x[h] = (t["rows"][0] if t.get("rows") else [None] * 99)[i]
        a, d = num(x.get("同意票數")), num(x.get("不同意票數"))
        old = n25 if area == "全國" else p25.get(area)
        ref.append({"area": area,
                    "r2025": old and {"agree": old["agree_ticket"], "disagree": old["disagree_ticket"],
                                      "agree_pct": round(100 * old["agree_ticket"] / max(1, old["agree_ticket"] + old["disagree_ticket"]), 2),
                                      "turnout": old["vote_to_votable"], "agree_to_votable": old["agree_to_votable"]},
                    "r2026": {"agree": a, "disagree": d, "agree_pct": round(100 * a / max(1, a + d), 2),
                              "turnout": num(x.get("已完成投票所投票率%")),
                              "agree_to_votable": num(x.get("有效同意票數對投票權人總數百分比%"))}})
    out["referendum"] = {"topic2025": "第21案：您是否同意第三核能發電廠經主管機關同意確認無安全疑慮後，繼續運轉？（2025-08-23）",
                         "topic2026": None, "rows": ref}
    q = f.question(f"{REF}F1/question.html")
    out["referendum"]["topic2026"] = f"第22案：{q['text']}" if q else "第22案"

    out["sources"] = [
        {"name": "2026 開票結果：中選會「115年選舉計票資訊查詢網站」", "url": "https://vote.cec.gov.tw/"},
        {"name": "2022 開票結果：中選會選舉資料庫開放資料（votedata.zip：2022-111年地方公職人員選舉、2022年嘉義市長重行選舉）",
         "url": "https://data.cec.gov.tw/%E9%81%B8%E8%88%89%E8%B3%87%E6%96%99%E5%BA%AB/"},
        {"name": "2025 公投第21案：中選會選舉資料庫", "url": "https://db.cec.gov.tw/ElecTable/Election?type=Referendum"},
    ]
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cec2022", required=True, help="voteData/2022-111年地方公職人員選舉 資料夾")
    ap.add_argument("--chiayi", required=True, help="2022年_嘉義市長重行選舉 資料夾")
    ap.add_argument("--out", default="docs/compare.json")
    a = ap.parse_args()
    data = build(a.cec2022, a.chiayi)
    write_json(data, a.out)
    if "□" in json.dumps(data, ensure_ascii=False):
        print("警告：輸出中有姓名含中選會自造字（顯示為 □），請在 compare.py 的 NAME_FIX 補上正確姓名")
    print(f"寫入 {a.out}：縣市長 {len(data['mayors'])}、宜蘭鄉鎮 {len(data['yilan_towns'])}、"
          f"里 {len(data['yilan_city_villages'])}、兩屆都參選 {len(data['repeats'])} 人")
