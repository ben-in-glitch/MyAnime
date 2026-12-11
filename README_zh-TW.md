# MyAnime · 動畫觀看紀錄系統

[English](README.md) | [繁體中文](README_zh-TW.md)

MyAnime 是在本機執行的動畫收藏與觀看紀錄工具。前端使用 HTML、CSS 和 JavaScript，FastAPI 提供網頁與 API，資料則儲存在 SQLite。

## 功能

- **探索動畫**：依片名搜尋，或按播出年份與季度瀏覽。可以預覽系列作品，勾選要加入待看的季度或劇場版。作品資料和封面來自 AniList，片名查詢也會使用 Bangumi 和 Wikidata。
- **管理觀看紀錄**：新增、編輯或刪除作品、季度及單集紀錄，管理觀看狀態、日期和評分。「+1 集」會補登第一個未記錄的集數，也可以一次補登剩餘集數。
- **瀏覽我的清單**：預設顯示「待看」，依播出年份、季度由新到舊排列。「已看完」依最後觀看日期排序，也能用作品名稱、年份、季度、類型和評分篩選。
- **查看觀看進度**：TV 與 TV_SHORT 計入季數，OVA 和特別篇計入集數，劇場版另外計數。開頁先載入季度摘要，點進度條才載入該季的單集明細。

## 安裝與啟動

需要 Python 3.10 以上和 SQLite 3.35 以上。Python 內建 SQLite 模組。探索與封面功能需要網路連線。

先在專案根目錄建立虛擬環境：

```sh
python -m venv venv
```

在 Windows PowerShell 啟用：

```powershell
.\venv\Scripts\Activate.ps1
```

在 macOS 或 Linux 啟用：

```sh
source venv/bin/activate
```

安裝套件並啟動。OpenCC 用於轉換中文片名。

```sh
python -m pip install -r requirements.txt
python run.py
```

在瀏覽器開啟 [MyAnime](http://127.0.0.1:8000/)。FastAPI 的互動式 API 文件在 [/docs](http://127.0.0.1:8000/docs)。

首次啟動會在專案根目錄建立 `myanime.db`，已有資料庫時會直接使用。若要備份收藏、評分與觀看紀錄，請保留這個檔案的副本。

## 專案結構

```text
MyAnime/
├── run.py                       # Uvicorn 啟動入口
├── requirements.txt
├── project/
│   ├── main.py                  # API 路由與前端網站
│   ├── db.py                    # SQLite 結構與查詢
│   ├── model.py                 # 資料模型
│   ├── validation.py            # 請求驗證
│   ├── services.py              # 搜尋與匯入流程
│   └── *_request.py             # AniList、Bangumi 和 Wikidata 查詢
└── frontEnd/
    ├── index.html               # 我的清單與探索動畫
    ├── main.css
    ├── js/                      # 前端 JavaScript 模組
    └── archive/                 # 舊版前端
```

### 前端 JavaScript 模組

| 檔案 | 用途 |
| --- | --- |
| `js/main.js` | 初始化網頁、切換畫面，並處理共用的點擊、表單等事件。 |
| `js/library.js` | 載入和呈現我的清單，處理篩選、排序與觀看紀錄編輯，並在需要時載入單集明細。 |
| `js/search.js` | 處理片名搜尋、季度瀏覽、結果顯示和分頁載入。 |
| `js/series-preview.js` | 比對搜尋結果、預覽系列作品，並將勾選的季度或劇場版加入清單。 |
| `js/title-api.js` | 呼叫後端比對 AniList 作品，並透過 Wikidata 和 Bangumi 查詢中文片名。 |
| `js/dialogs.js` | 管理編輯表單與確認視窗。 |
| `js/ui.js` | 提供共用的頁面渲染、封面預覽、日期和提示訊息工具。 |

## 關於這個專案

我從 2025 年 8 月開始學程式。MyAnime 是我的第二個專案，初版是 2026 年 2 月的學習半年回顧，v2.0 則從 **2026 年 11 月**開始開發。

這是我用來練習寫程式和從頭建構專案的非商業個人作品。前端網頁的版面與互動由 **ChatGPT 設計和實作**。我主要著重在後端工程，包括資料模型、SQLite 查詢和 API 設計。

v1.0 Timeline
- SQLite · 2026-01-05
- FastAPI · 2026-01-08
- HTML · 2026-01-15
- JavaScript · 2026-01-16
- CSS · 2026-01-29

## 外部 API 與內容

- **AniList** 提供公開的動畫資料、播出資訊、系列關聯與封面連結。其條款限制大量蒐集資料，也限制具競爭性且非互補的服務使用 API，其中包括動畫追蹤服務。公開展示或部署前，請先確認使用方式是否符合規範。 [AniList API 使用條款](https://docs.anilist.co/guide/terms-of-use)
- **Bangumi** 用於作品搜尋和中文片名查詢。 [Bangumi API 文件](https://github.com/bangumi/api)
- **Wikidata** 用於查詢 AniList ID 對應的中文片名。 [Wikidata 資料存取規範](https://www.wikidata.org/wiki/Wikidata:Data_access)

觀看紀錄與評分儲存在本機 SQLite。探索功能查詢的是公開的作品資料，不需要連結外部帳號。第三方資料、封面與商標仍受各來源的條款與權利規範約束。若發現某項整合或內容不符合服務條款，或收到權利人的移除要求，我會停用相關整合或移除相關內容。

## 學習資源與致謝

- [SQLite Python 教學](https://www.sqlitetutorial.net/sqlite-python/)協助我學習如何用 Python 操作 SQLite。
- [彭彭的 YouTube 課程](https://www.youtube.com/@cwpeng-course)協助我學習前端與 FastAPI 的整合。
- 感謝 ChatGPT 協助解答程式問題，也感謝 Jerry 提供專案想法和程式建議。
- 舊版前端的照片來自 [Unsplash](https://unsplash.com/)。
