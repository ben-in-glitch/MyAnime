# MyAnime · Anime Watch Tracker

[English](README.md) | [繁體中文](README_zh-TW.md)

MyAnime is a local anime library and watch tracker. The browser interface uses HTML, CSS and JavaScript. FastAPI serves the interface and the API, and SQLite stores your library.

## Features

- **Discover anime.** Search by title or browse a release year and season. Preview related entries, select individual seasons or films, and add them to your watchlist. Anime metadata and cover art come from AniList. Title lookup also uses Bangumi and Wikidata.
- **Track your library.** Manage works, seasons and episode logs, and record viewing status, dates and ratings. Use **+1 episode** to log the first unwatched episode or mark the remaining episodes as watched at once.
- **Browse your watch history.** The library opens on **Plan to watch** and sorts by release year and season, newest first. **Finished** sorts by the most recent recorded watch date. You can also filter by title, year, season, format and rating.
- **Read progress at a glance.** TV and TV Short entries count toward season totals. OVA and specials contribute to episode totals, and movies are counted separately. Season summaries load with the library. Click the progress bar to load that season’s episode details.

## Run locally

Use Python 3.10 or later and SQLite 3.35 or later. Python includes the SQLite module. Discovery and artwork require an internet connection.

Create a virtual environment from the project root:

```sh
python -m venv venv
```

Activate it in Windows PowerShell:

```powershell
.\venv\Scripts\Activate.ps1
```

Or activate it in macOS or Linux:

```sh
source venv/bin/activate
```

Install the dependencies and start the server. OpenCC is used for Chinese title conversion.

```sh
python -m pip install -r requirements.txt
python run.py
```

Open [MyAnime](http://127.0.0.1:8000/) in your browser. FastAPI’s interactive API reference is at [/docs](http://127.0.0.1:8000/docs).

On first startup, MyAnime creates `myanime.db` in the project root. An existing database is opened in place. Keep a copy of this file to back up your library, ratings and watch history.

## Project structure

```text
MyAnime/
├── run.py                       # Uvicorn entry point
├── requirements.txt
├── project/
│   ├── main.py                  # API routes and frontend hosting
│   ├── db.py                    # SQLite schema and queries
│   ├── model.py                 # Data models
│   ├── validation.py            # Request validation
│   ├── services.py              # Search and import workflows
│   └── *_request.py             # AniList, Bangumi and Wikidata clients
└── frontEnd/
    ├── index.html               # Library and discovery views
    ├── main.css
    ├── js/                      # Browser modules
    └── archive/                 # Earlier frontend
```

### Frontend modules

| File | Purpose |
| --- | --- |
| `js/main.js` | Starts the app, switches views and handles shared page events. |
| `js/library.js` | Loads and renders the library, manages filters and sorting, and edits watch records. Episode details load on demand. |
| `js/search.js` | Runs title searches and seasonal browsing, renders results and loads additional pages. |
| `js/series-preview.js` | Matches search results, previews related entries and imports selected seasons or films. |
| `js/title-api.js` | Calls the backend to match AniList titles and look up Chinese names through Wikidata and Bangumi. |
| `js/dialogs.js` | Handles edit forms and confirmation dialogs. |
| `js/ui.js` | Provides shared UI utilities for rendering, artwork previews, dates and notifications. |

## About this project

I started learning programming in August 2025. MyAnime is my second project. The original version was a review of my first six months of learning in February 2026, and I started v2.0 in November 2026.

This is a personal, non-commercial project for practicing programming and building an application end to end. ChatGPT designed and implemented the web interface and browser interactions. My main focus is backend engineering, including the data model, SQLite queries and API design.

v1.0 Timeline
- SQLite · 2026-01-05
- FastAPI · 2026-01-08
- HTML · 2026-01-15
- JavaScript · 2026-01-16
- CSS · 2026-01-29

## External APIs and content

- **AniList** supplies public anime metadata, release information, related entries and cover image links. Its terms restrict bulk collection and use in competing, non-complementary services, including anime trackers. Check whether your use is permitted before publishing or hosting an instance. [AniList API terms](https://docs.anilist.co/guide/terms-of-use)
- **Bangumi** supports title search and Chinese title lookup. [Bangumi API documentation](https://github.com/bangumi/api)
- **Wikidata** supplies Chinese title labels associated with AniList IDs. [Wikidata data access](https://www.wikidata.org/wiki/Wikidata:Data_access)

Watch history and ratings are stored in the local SQLite database. The discovery features query public metadata without connecting to your accounts. Third-party data, cover art and trademarks remain subject to their respective terms and rights. If an integration or included content conflicts with a provider’s terms, or a rights holder requests removal, I will disable the affected integration or remove the relevant content.

## Learning resources and credits

- The [SQLite Python tutorial](https://www.sqlitetutorial.net/sqlite-python/) helped me learn to work with SQLite from Python.
- [彭彭的 YouTube 課程](https://www.youtube.com/@cwpeng-course) helped me connect the frontend to FastAPI.
- ChatGPT helped answer my programming questions. Jerry contributed project ideas and coding suggestions.
- The earlier frontend used stock photography from [Unsplash](https://unsplash.com/).
