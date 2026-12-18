# MyAnime 2.0 · Anime Watch Tracker

[English](README.md) | [繁體中文](README_zh-TW.md)

**“Which episode was I on?” “Is that show getting another season?”**

I built MyAnime to keep track of my own anime collection. Finish an episode and click **+1** on the poster. Browse seasonal releases when you want something new. Open the update center to see which familiar series are coming back.

I'm currently working on **v2.0**. The interface is in Traditional Chinese. Your library, ratings and watch history live on your computer. You can use MyAnime without signing in to an external account.

## What you can do in 2.0

### Discover anime · 探索動畫

- Search by title or browse releases along a seasonal timeline. Preview prequels, sequels and films, then select the entries you want to watch.
- Saved seasons are marked in the preview. When you find a missing season, you can add it to the series already in your library.
- AniList provides metadata, series relationships and artwork. Wikidata, Bangumi and OpenCC help look up and convert Chinese titles.

### My library · 我的清單

- Organize shows by **Plan to watch**, **Up next**, **Watching**, **Finished** or **Dropped**. Filter by title, year, season, format or average series rating.
- **+1 集** logs the first episode without a watch record. **一鍵看完** fills in the remaining episodes with today's date and keeps existing watch dates.
- Open a series to see ratings and progress by season. Expand a progress bar to load episode details and edit episode numbers, titles and watch dates.
- Want to revisit what you finished in a particular year? Switch to **Finished** and the year filter changes from release year to completion year.

### Update center · 更新中心

Click the bell to switch between **Missing details** and **Sequel recommendations**. Both use the same frequency but keep separate last-check dates. Choose manual only, monthly, quarterly or yearly. **Opening the web app** runs any checks that are due, one at a time. There is no background scheduler running while the site is closed.

| Feature | How it works |
| --- | --- |
| Missing details | Checks entries missing a year, release season or episode count. It also looks up missing Chinese titles for those entries, preserves existing values and reports what changed. |
| Sequel recommendations | Scans the previous, current and next two release seasons. It matches prequels against your library, skipping saved or blocked releases and matches based solely on dropped seasons. |

Results are grouped by release season and selected by default. Toggle a whole season, uncheck a title to skip it for now, or block it from future recommendations. Submitting saves your choices and dismisses the report in one database transaction.

Recommendations in v2.0 use **AniList's prequel relationships**. For example, if season two is in your library, season three can appear once it enters the search window. A missing release date, an incomplete relationship or a gap in your collection can prevent a match.

## Run locally

Use Python 3.10 or later and SQLite 3.35 or later. Python includes the SQLite module. Discovery, artwork and update checks require an internet connection.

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

### Local settings and backups

Run `python run.py` to use the defaults. To customize them, create a `.env` file in the project root. This example leaves database deletion disabled.

```dotenv
MYANIME_PORT=8000
DELETE_DB_PASSWORD=
```

- `MYANIME_PORT` sets the local port. Adjust the browser URL if you change it.
- When `DELETE_DB_PASSWORD` is empty or unset, `DELETE /delete_db` refuses to run. If enabled, the endpoint requires the matching password in the `X-Admin-Key` header. **This operation deletes the entire database.** The password protects only this endpoint. Keep `.env` out of version control.
- On first startup, MyAnime creates `myanime.db` in the project root. Stop the server before copying the file for backup. Before upgrading from 1.0, back up your data and check the schema. Startup does not automatically migrate every legacy column.

## Project structure

```text
MyAnime/
├── run.py                   # Local settings and Uvicorn entry point
├── requirements.txt
├── project/
│   ├── main.py              # FastAPI routes, access checks and frontend hosting
│   ├── services.py          # Search, metadata updates, sequel matching and batch saves
│   ├── db.py                # SQLite schema, queries and connections
│   ├── model.py             # Pydantic models
│   ├── validation.py        # Input validation
│   ├── *_request.py         # AniList, Bangumi and Wikidata clients
│   └── archive/             # Retired routes, queries and models
└── frontEnd/
    ├── index.html           # Views, dialogs and templates
    ├── *.css                # Shared, library and discovery styles
    ├── js/                  # Browser modules
    └── archive/             # Earlier frontend
```

| Frontend feature | Files in `frontEnd/js/` |
| --- | --- |
| Navigation, shared controls and dialogs | `main.js`, `ui.js`, `dialogs.js` |
| Library, posters and watch progress | `library.js`, `library-grid.js`, `poster-season.js` |
| Discovery, seasonal browsing and pagination | `search.js`, `search-grid.js`, `season-pagination.js` |
| Title matching, series previews and imports | `title-api.js`, `series-preview.js`, `saved-titles.js` |
| Scheduled checks, reports and sequel selection | `season-updates.js` |

## About this project

I started learning programming in August 2025. MyAnime is my second project, a personal, non-commercial app.

I designed and built the **v1.0 frontend** myself. For **v2.0**, ChatGPT designed and implemented the web interface and browser interactions. I focused on backend engineering, including data modeling, SQLite queries, API design and update workflows.

## Statement on external APIs and third-party content

I built MyAnime to keep track of the anime I watch and to learn programming along the way. It's a personal, non-commercial project. I use the following third-party services to look up information about anime.

- **AniList** provides anime metadata, release information, series relationships and links to cover art. [API terms of use](https://docs.anilist.co/guide/terms-of-use)
- **Bangumi** supports anime searches and Chinese title lookups. [API documentation](https://github.com/bangumi/api)
- **Wikidata** provides Chinese titles associated with AniList IDs. [Data access guidelines](https://www.wikidata.org/wiki/Wikidata:Data_access)

I store my watch history and ratings in a local SQLite database. Looking up anime information requires no linked third-party accounts.

I respect each provider's terms of use and intellectual property rights. All rights to third-party data, images, trademarks and related content remain with their respective owners.

Please contact me if any feature or content infringes on your rights or conflicts with a provider's terms of use, or if you hold the rights to material you would like removed. I will respond promptly and work with you to make changes, disable the affected feature or remove the content.

## Learning resources and credits

- The [SQLite Python tutorial](https://www.sqlitetutorial.net/sqlite-python/) helped me learn to work with SQLite from Python.
- [彭彭的 YouTube 課程](https://www.youtube.com/@cwpeng-course) helped me connect the frontend to FastAPI.
- ChatGPT helped answer my programming questions. Jerry contributed project ideas and coding suggestions.
- The earlier frontend used stock photography from [Unsplash](https://unsplash.com/).

### Reflections on working with AI

Starting with v2.0, working with ChatGPT felt a bit like being on a two-person team. I'd describe a feature and how I wanted to use it. ChatGPT would build the interface and tell me what data it needed, and I'd write the API. Sometimes I built the backend first, only to discover when we connected the two that my API returned data in a different format than the frontend expected.

That back-and-forth was where I learned the most. We'd trace a bug to a particular field, discuss which side should change, and try again. Watching an idea in my head become a feature I could use every day showed me how much we could accomplish by dividing the work and solving problems together.

## Version history and personal notes

### v1.0 · Keeping a watch log | February 2026

Six months into learning to program, I wanted to see if I could start with a database table and build a web app I could actually use. I learned each tool as I needed it. I kept the dates because I wanted to remember how it came together.

| 2026 | What I started learning |
| --- | --- |
| January 5 | SQLite, to save each watch record |
| January 8 | FastAPI, to let the browser read and write those records |
| January 15 | HTML, to build the list and forms |
| January 16 | JavaScript, to make the buttons do something |
| January 29 | CSS, to give the page a look of its own |

The first version let me manually add, edit and delete series, seasons and episodes. I could search, filter, rate shows and track my watch status.

### v2.0 · Waiting for the next season | Current progress

When I came back to MyAnime in November 2026, I started paying attention to the little things I did every day. How many clicks should it take to log an episode? Would I remember to look up a show if it took two years to get another season?

| When | What changed |
| --- | --- |
| November | Started work on 2.0 and revisited the library, search and watch history workflows. |
| December 2–12 | Reorganized the app, connected external data sources and added seasonal browsing, title matching and selective imports to cut down on typing. |
| December 16 | Added a poster grid, a series drawer, quick progress updates and clearer ratings. |
| December 17–18 | Added the update center, missing detail checks, sequel recommendations, a blacklist, batch saves and a shared schedule. |

My original approach was to check each anime in my library for sequels, one at a time. With 398 candidate IDs in my library, a single search required at least 398 API requests. That's when I started getting Too Many Requests errors.

Then I tried looking at the problem from another angle. What if I started with upcoming anime and checked which ones had a prequel in my library?

In one test covering four release seasons, the reverse search found 21 sequels in just 9 API requests, about 97.7% fewer than the original 398.

### v3.0 · What should I watch next? | Planning

MyAnime can now find sequels to shows in my library. Could it also tell when I'd enjoy a show I've never heard of? That's the question I'd like to explore in v3.0. I'm curious about using my watch history and ratings to experiment with machine learning (ML) for anime recommendations and classification.

- **Personalized recommendations.** Could ratings, completed shows and dropped series help me discover something outside my library?
- **Anime classification.** Which shows would a model group together? How would those groups compare with the ones in my head?
- **Reasons for recommendations.** If a suggestion surprises me, I'd like to see which shows in my history led to it.

These are ideas I'm still exploring. The algorithms, data sources and scope are open questions.
