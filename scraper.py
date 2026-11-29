#!/usr/bin/env python3
"""從中選會「115年選舉計票資訊查詢網站」(https://vote.cec.gov.tw/) 抓取開票數據。

只用 Python 標準函式庫。執行一次會輸出 data.json：
    python3 scraper.py docs/data.json
"""
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

LOCAL = "https://vote.cec.gov.tw/2026-local/zh-TW/"
REF = "https://vote.cec.gov.tw/2026-ref/zh-TW/"
TW = timezone(timedelta(hours=8))
UA = "vote2026-monitor/1.0 (+https://github.com/marginli/vote_2026)"

COUNTIES = [
    ("63000", "臺北市"), ("65000", "新北市"), ("68000", "桃園市"), ("66000", "臺中市"),
    ("67000", "臺南市"), ("64000", "高雄市"), ("10004", "新竹縣"), ("10005", "苗栗縣"),
    ("10007", "彰化縣"), ("10008", "南投縣"), ("10009", "雲林縣"), ("10010", "嘉義縣"),
    ("10013", "屏東縣"), ("10002", "宜蘭縣"), ("10015", "花蓮縣"), ("10014", "臺東縣"),
    ("10016", "澎湖縣"), ("09020", "金門縣"), ("09007", "連江縣"), ("10017", "基隆市"),
    ("10018", "新竹市"), ("10020", "嘉義市"),
]
YILAN = "10002"
YILAN_CITY = "010"
YILAN_CITY_VILLAGES = [
    ("001", "神農里"), ("002", "民權里"), ("008", "進士里"), ("009", "南橋里"), ("010", "建業里"),
    ("011", "南津里"), ("012", "凱旋里"), ("013", "黎明里"), ("014", "東村里"), ("015", "延平里"),
    ("016", "七張里"), ("017", "慈安里"), ("018", "新民里"), ("019", "東門里"), ("021", "小東里"),
    ("022", "菜園里"), ("023", "孝廉里"), ("024", "新生里"), ("025", "茭白里"), ("026", "北津里"),
    ("027", "梅洲里"), ("028", "北門里"), ("031", "中山里"), ("032", "西門里"), ("034", "南門里"),
    ("035", "負郭里"), ("036", "民族里"), ("037", "建軍里"), ("038", "思源里"), ("039", "文化里"),
    ("040", "復興里"), ("041", "成功里"), ("042", "新東里"), ("043", "七結里"), ("044", "泰山里"),
    ("045", "大新里"), ("046", "中興里"), ("047", "擺厘里"),
]


def code(c="00000", y="00", d="000", v="000", b="0000"):
    """中選會頁面編碼：縣市(5) 選區(2) 鄉鎮(3) 村里(3) 投票所(4)。"""
    return f"{c}{y}{d}{v}{b}"


def build_sections():
    """回傳要監測的所有頁面，依頁籤分組。"""
    mayor = [{"id": f"TC-{c}", "name": n, "url": f"{LOCAL}TC/{code(c)}.html"} for c, n in COUNTIES]

    ref = [{"id": "F1-00000", "name": "全國", "url": f"{REF}F1/{code()}.html"}]
    ref += [{"id": f"F1-{c}", "name": n, "url": f"{REF}F1/{code(c)}.html"} for c, n in COUNTIES]

    city_mayor = [{"id": "TD-yilan-city", "name": "宜蘭市長",
                   "url": f"{LOCAL}TD/{code(YILAN, d=YILAN_CITY)}.html"}]

    council = []
    for y in range(1, 14):
        prefix = "T1" if y <= 10 else ("T2" if y == 11 else "T3")
        council.append({"id": f"{prefix}-{y:02d}", "name": f"第{y}選區",
                        "url": f"{LOCAL}{prefix}/{code(YILAN, y=f'{y:02d}')}.html"})

    reps = [{"id": f"T4-{y:02d}", "name": f"第{y}選區",
             "url": f"{LOCAL}T4/{code(YILAN, y=f'{y:02d}', d=YILAN_CITY)}.html"} for y in range(1, 5)]

    village = [{"id": f"TV-{v}", "name": n,
                "url": f"{LOCAL}TV/{code(YILAN, d=YILAN_CITY, v=v)}.html"} for v, n in YILAN_CITY_VILLAGES]

    return [
        {"id": "mayor", "name": "縣市長", "kind": "candidates", "items": mayor},
        {"id": "referendum", "name": "公投", "kind": "referendum", "items": ref,
         "question_url": f"{REF}F1/question.html"},
        {"id": "yilan-city-mayor", "name": "宜蘭市長", "kind": "candidates", "items": city_mayor},
        {"id": "yilan-council", "name": "宜蘭縣議員", "kind": "candidates", "items": council},
        {"id": "yilan-city-reps", "name": "宜蘭市民代表", "kind": "candidates", "items": reps},
        {"id": "yilan-city-village", "name": "宜蘭市里長", "kind": "candidates", "items": village},
    ]


class _TableParser(HTMLParser):
    """把中選會的 HTML 片段轉成：標題、說明列、表格、更新時間。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.bullets = []
        self.tables = []
        self.footer = ""
        self._stack = []
        self._in_title = self._in_bullet = self._in_footer = False
        self._cell = None
        self._row = None
        self._table = None
        self._in_thead = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class", "") or ""
        ident = a.get("id", "") or ""
        if tag == "div" and "vote-table-header-title" in cls:
            self._in_title = True
        if tag == "div" and "bullet" in cls.split():
            self._in_bullet = True
            self.bullets.append("")
        if tag == "div" and ident == "vote-table-footer":
            self._in_footer = True
        if tag == "table":
            self._table = {"headers": [], "rows": []}
        elif tag == "thead":
            self._in_thead = True
        elif tag == "tr" and self._table is not None:
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = {"text": "", "imgs": []}
        elif tag == "img" and self._cell is not None:
            alt = a.get("alt") or a.get("title") or ""
            src = a.get("src") or ""
            self._cell["imgs"].append(alt or src.rsplit("/", 1)[-1])

    def handle_endtag(self, tag):
        if tag == "div":
            # 標題/說明列/頁尾都是單層 div，遇到 div 結束即可關閉
            if self._in_bullet:
                self._in_bullet = False
            elif self._in_title:
                self._in_title = False
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            text = " ".join(self._cell["text"].split())
            if not text and self._cell["imgs"]:
                text = self._cell["imgs"][0]
            self._row.append(text)
            self._cell = None
        elif tag == "tr" and self._row is not None and self._table is not None:
            if self._in_thead:
                self._table["headers"] = self._row
            else:
                self._table["rows"].append(self._row)
            self._row = None
        elif tag == "thead":
            self._in_thead = False
        elif tag == "table" and self._table is not None:
            self.tables.append(self._table)
            self._table = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell["text"] += data
        elif self._in_bullet:
            self.bullets[-1] += data
        elif self._in_title:
            self.title += data
        if self._in_footer:
            self.footer += data


def _num(s):
    s = (s or "").replace(",", "").strip()
    try:
        return float(s) if "." in s else int(s)
    except ValueError:
        return None


def parse_page(html):
    p = _TableParser()
    p.feed(html)
    meta = {}
    for b in p.bullets:
        b = " ".join(b.split())
        m = re.match(r"(.+?)\s*[:：]\s*(.+)", b)
        if not m:
            continue
        k, v = m.group(1), m.group(2)
        if "已送投票所數" in k:
            r = re.match(r"(\d+)\s*/\s*(\d+)", v)
            if r:
                meta["reported"], meta["total"] = int(r.group(1)), int(r.group(2))
        elif "應選人數" in k:
            meta["seats"] = _num(v)
        elif "婦女" in k:
            meta["women_seats"] = _num(v)
        else:
            meta[k] = v
    m = re.search(r"資料(?:更新)?時間[:：]?\s*([0-9/]+\s+[0-9:]+)", " ".join(p.footer.split()))
    return {
        "title": " ".join(p.title.split()),
        "meta": meta,
        "tables": p.tables,
        "cec_updated": m.group(1) if m else None,
    }


class Fetcher:
    """抓頁面；同一網址會帶 If-Modified-Since，沒變動時中選會回 304，省流量。"""

    def __init__(self, workers=8, timeout=15):
        self.cache = {}  # url -> (last_modified, parsed)
        self.questions = {}
        self.lock = threading.Lock()
        self.workers = workers
        self.timeout = timeout

    def fetch(self, url):
        headers = {"User-Agent": UA}
        with self.lock:
            cached = self.cache.get(url)
        if cached and cached[0]:
            headers["If-Modified-Since"] = cached[0]
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                html = r.read().decode("utf-8", "replace")
                parsed = parse_page(html)
                with self.lock:
                    self.cache[url] = (r.headers.get("Last-Modified"), parsed)
                return parsed, None
        except urllib.error.HTTPError as e:
            if e.code == 304 and cached:
                return cached[1], None
            err = f"HTTP {e.code}"
        except Exception as e:  # 網路錯誤：沿用上次成功的資料
            err = f"{type(e).__name__}: {e}"
        if cached:
            return cached[1], err
        return None, err

    def question(self, url):
        """公投主文：內容不會變，抓到一次就沿用。"""
        if url not in self.questions:
            try:
                self.questions[url] = fetch_question(url)
            except Exception:
                return None
        return self.questions[url]

    def run(self):
        sections = build_sections()
        jobs = [it for s in sections for it in s["items"]]
        t0 = time.time()
        with ThreadPoolExecutor(self.workers) as ex:
            results = list(ex.map(lambda it: self.fetch(it["url"]), jobs))
        errors = 0
        for it, (parsed, err) in zip(jobs, results):
            if parsed:
                it.update(parsed)
            if err:
                it["error"] = err
                errors += 1
        for s in sections:
            if s.get("question_url"):
                s["question"] = self.question(s["question_url"])
        return {
            "generated_at": datetime.now(TW).isoformat(timespec="seconds"),
            "fetch_seconds": round(time.time() - t0, 2),
            "errors": errors,
            "source": {
                "name": "中央選舉委員會「115年選舉計票資訊查詢網站」",
                "url": "https://vote.cec.gov.tw/",
                "local_url": "https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html",
                "ref_url": "https://vote.cec.gov.tw/2026-ref/zh-TW/indexP.html",
                "note": "開票結果以中央選舉委員會公告為準；中選會資料每分鐘更新。",
            },
            "sections": sections,
        }


def fetch_question(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as r:
        html = r.read().decode("utf-8", "replace")
    text = re.sub(r"<[^>]+>", "\n", html)
    lines = [" ".join(l.split()) for l in text.splitlines()]
    lines = [l for l in lines if l]
    title = next((l for l in lines if "主文" in l), "")
    body = [l for l in lines if l != title]
    return {"title": title, "text": " ".join(body)}


def write_json(data, path):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "data.json"
    data = Fetcher().run()
    write_json(data, out)
    print(f"{data['generated_at']} 寫入 {out}，耗時 {data['fetch_seconds']}s，錯誤 {data['errors']}")
