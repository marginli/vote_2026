# 2026 九合一開票監測（縣市長・公投・宜蘭）

監測 2026-11-28（115年）地方公職人員選舉與全國性公民投票的開票進度：

| 頁籤 | 內容 |
|---|---|
| 縣市長 | 22 縣市（含直轄市）首長，宜蘭縣排第一 |
| 公投 | 全國性公民投票第22案：全國＋各縣市，含 25% 門檻 |
| 宜蘭市長 | 宜蘭縣宜蘭市長 |
| 宜蘭縣議員 | 第1～13選區（第11區平地原住民、第12～13區山地原住民） |
| 宜蘭市民代表 | 宜蘭市第1～4選區 |
| 宜蘭市里長 | 宜蘭市 38 個里，可搜尋里名或候選人 |
| 兩屆交叉分析 | 本屆 2026 vs 上屆 2022：縣市長政黨輪替與得票率、宜蘭縣長 12 鄉鎮市、宜蘭縣議員與市民代表席次、宜蘭市長、宜蘭市里長連任、兩屆都參選者得票、投票率；公投比 2025 年第 21 案（核三） |

## 資料來源

所有票數都取自 **中央選舉委員會「115年選舉計票資訊查詢網站」** <https://vote.cec.gov.tw/>
（[地方公職人員選舉](https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html)、[全國性公民投票](https://vote.cec.gov.tw/2026-ref/zh-TW/indexP.html)）。
網頁上每張卡片都有「中選會原始頁面」連結。開票結果以中選會公告為準；中選會資料本身每分鐘更新。

## 兩種用法

### 1. 本機即時版（每 5 秒抓一次）

只需要 Python 3，不用安裝套件：

```bash
python3 server.py                 # 打開 http://localhost:8000
python3 server.py --host 0.0.0.0  # 同一個 Wi-Fi 的手機用 http://<電腦IP>:8000 開
```

### 2. 公開版（GitHub Pages）

`.github/workflows/update.yml` 在 GitHub Actions 上抓資料並發布到 GitHub Pages，大約每 1 分鐘一輪（每 5 分鐘排程備援）。
網頁每 5 秒檢查一次有沒有新資料。所有投票所都回報、或到 2026-11-29 06:00 之後就自動停止。

## 交叉分析資料（compare.py）

`docs/compare.json` 由 `compare.py` 產生，全部是中選會官方資料：

- 2026：中選會計票網站最終結果（含 SC 選舉概況頁的投票率）
- 2022：[中選會選舉資料庫開放資料](https://data.cec.gov.tw/選舉資料庫/) `votedata.zip` 的「2022-111年地方公職人員選舉」與「2022年_嘉義市長重行選舉」
- 2025 公投第 21 案：[中選會選舉資料庫](https://db.cec.gov.tw/ElecTable/Election?type=Referendum)

```bash
curl -LO "https://data.cec.gov.tw/選舉資料庫/votedata.zip" && unzip votedata.zip -d cec
python3 compare.py --cec2022 "cec/votedata/votedata/voteData/2022-111年地方公職人員選舉" \
                   --chiayi "cec/votedata/votedata/2022年_嘉義市長重行選舉"
```

比對規則：「政黨輪替」＝換了不同政黨的人當選（同一人連任但黨籍改變另外標示）；「同一人」＝同一種選舉、同選區、同姓名。
中選會註記：◎ 當選、● 婦女應當選、- 排擠、? 同票待抽籤、＜ 未達最低當選票數。

## 檔案

- `scraper.py`：抓取＋解析中選會頁面，輸出 JSON（沒變動的頁面用 If-Modified-Since，中選會回 304）
- `server.py`：本機伺服器，背景每 5 秒抓取
- `compare.py`：產生兩屆交叉分析資料 `docs/compare.json`
- `docs/`：網頁（電腦、手機都可用）
