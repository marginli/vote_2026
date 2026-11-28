#!/usr/bin/env python3
"""本機開票監測伺服器：每 5 秒向中選會抓一次票數，並提供網頁。

    python3 server.py                 # 開 http://localhost:8000
    python3 server.py --host 0.0.0.0  # 讓同一個網路的手機也能看
"""
import argparse
import http.server
import json
import os
import threading
import time
from functools import partial

from scraper import Fetcher

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs")
STATE = {"json": b'{"sections":[],"loading":true}'}


def poll_loop(interval):
    fetcher = Fetcher()
    while True:
        t0 = time.time()
        try:
            data = fetcher.run()
            data["mode"] = "local"
            data["interval"] = interval
            STATE["json"] = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            print(f"{data['generated_at']} 更新完成，耗時 {data['fetch_seconds']}s，錯誤 {data['errors']}", flush=True)
        except Exception as e:
            print(f"抓取失敗：{e}", flush=True)
        time.sleep(max(0.5, interval - (time.time() - t0)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] == "/data.json":
            body = STATE["json"]
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--interval", type=float, default=5.0, help="抓取間隔秒數（預設 5）")
    a = ap.parse_args()
    threading.Thread(target=poll_loop, args=(a.interval,), daemon=True).start()
    srv = http.server.ThreadingHTTPServer((a.host, a.port), partial(Handler, directory=ROOT))
    shown = "localhost" if a.host in ("127.0.0.1", "0.0.0.0") else a.host
    print(f"開票監測：http://{shown}:{a.port}/  （每 {a.interval:g} 秒抓中選會，Ctrl+C 結束）", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
