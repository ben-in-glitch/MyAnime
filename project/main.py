from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .db import AnimeDB
from fastapi import FastAPI, Query, Body, HTTPException
from pydantic import BaseModel, ValidationError
from requests import RequestException
from datetime import date
from fastapi.middleware.cors import CORSMiddleware
from typing import Annotated,Literal
from fastapi.staticfiles import StaticFiles
from .validation import anime_fields, episode_fields, season_fields

import project.anilist_request
from .services import SearchAnimeService, StoreAnimeService
from .wikidata_request import get_chinese_titles

from .model import (
    Anime, AnimeResolveQuery, AnimeUpdate, EpisodeCountQuery, EpisodeFilters,
    EpisodeLog, EpisodeLogUpdate, SeasonFilters, SeasonStatus, SeasonStatusUpdate,AppSettingUpdate,
    UpdateReport, AniListSeasonData, AnimeTitleLookup
)

#2026-01-08

db = AnimeDB()

@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


StatusType = Literal["plan","next","watching","finished","quit"]
# --------------------------------------index/set-up-----------------------------------------------


@app.post("/init")
def init():
    initialized = db.init_db()
    status = "database created and initialized" if initialized else "database already exists"
    return {"init":initialized,
            "status":status}

@app.delete("/delete_db")
def delete_db():
    return db.remove_db()

# --------------------------------------anime----------------------------------------------------
@app.get("/anime")
def anime():
    return db.lookup_anime()

@app.post("/anime")
def create_anime(body: dict = Body(...)):
    fields = anime_fields(body, creating=True)
    anime = Anime(**fields)
    added, anime_id = db.anime_get_or_create(anime)
    status = "anime created successfully" if added else f"{anime.title} is already in your list"
    return {"status": status, **fields, "id": anime_id}


@app.patch("/anime/{anime_id}")
def update_anime(anime_id: int, body: dict = Body(...)):
    anime = AnimeUpdate(id=anime_id, **anime_fields(body, creating=False))
    if db.anime_update(anime):
        return {"status": "anime updated successfully"}

    return {"status": "failed to update anime"}

@app.delete("/anime/{anime_id}")
def anime(anime_id:int):
    delete, anime_title = db.anime_delete(anime_id)

    status = f"{anime_title} was deleted successfully" if delete else "failed to delete anime"

    return {"status": status,
            "id":anime_id}
# --------------------------------------season_status----------------------------------------------------
@app.get("/anime/{anime_id:int}")
def list_seasons(anime_id: int):
    return db.lookup_season_status(SeasonFilters(anime_id=anime_id))


@app.post("/anime/{anime_id}/seasons")
def create_season(anime_id: int, body: dict = Body(...)):
    season = SeasonStatus(anime_id=anime_id, **season_fields(body, creating=True))
    added, season_status_id = db.season_status_get_or_create(season)
    if not added:
        raise HTTPException(status_code=409, detail="AniList ID is already linked to another anime")
    return {"res": added,
            "season_status_id": season_status_id, 
            "status": "new season created successfully"}


@app.patch("/seasons/{season_status_id}")
def update_season(season_status_id: int, body: dict = Body(...)):
    season = SeasonStatusUpdate(id=season_status_id, **season_fields(body, creating=False))
    if db.season_status_update(season):
        return {"status": "season status updated successfully"}
    return {"status": "failed to update season status"}


@app.delete("/seasons/{season_status_id}")
def season_status(season_status_id:int):
    delete, anime_info = db.season_status_delete(season_status_id)
    title, delete_season = anime_info if anime_info else (None,None)

    status = "season status deleted successfully" if delete else "failed to delete season status"

    return {"status": status,
            "season_status_id": season_status_id,
            "anime": title,
            "season": delete_season}
# --------------------------------------episode_log----------------------------------------------------
@app.get("/seasons/{season_status_id}/episodes")
def list_episodes(season_status_id: int):
    return db.lookup_episode_log(EpisodeFilters(season_status_id=season_status_id))


@app.post("/seasons/{season_status_id}/episodes")
def create_episode(season_status_id: int, body: dict = Body(...)):
    log = EpisodeLog(season_status_id=season_status_id, **episode_fields(body, creating=True))
    added, episode_log_id = db.episode_log_get_or_create(log)
    db.update_status(season_status_id)
    status = "episode log added successfully" if added else "episode already exists"
    return {
        "res": added,
        "status": status,
        "episode_log_id": episode_log_id,
        "episode": log.episode,
        "title": log.episode_title,
        "watch_date": log.watch_date,
    }


@app.patch("/episodes/{episode_id}")
def update_episode(episode_id: int, body: dict = Body(...)):
    log = EpisodeLogUpdate(id=episode_id, **episode_fields(body, creating=False))
    updated = db.episode_log_update(log)
    status = "episode log updated successfully" if updated else "failed to update episode log"
    return {"res": updated, "status": status}


@app.delete("/episodes/{episode_id}")
def episode_log(episode_id:int):
    delete,episode_info = db.episode_log_delete(episode_id)
    title, delete_season,delete_episode, episode_title = episode_info if episode_info else (None,None,None,None)
    
    status = "episode log deleted successfully" if delete else "failed to delete episode log"

    return {"status": status,
            "title": title,
            "season": delete_season,
            "episode": delete_episode}
# --------------------------------------look_up----------------------------------------------------
@app.get("/lookup/anime")
def anime(title=""):
    return db.lookup_anime(title)

@app.get("/lookup/season_status")
def season_status(anime_id:int = None,
                  get_season:str = None,
                  status:str = None,
                  season_title:str = None,
                  total_episodes:int = None,
                  air_year:int = None,
                  air_season:str = None,
                  rate:int = None):
    status = status.lower() if status is not None else None
    air_season = air_season.lower() if air_season is not None else None
    
    try:
        filters = SeasonFilters(
            anime_id=anime_id, type=get_season, status=status, season_title=season_title,
            total_episodes=total_episodes, air_year=air_year, air_season=air_season, rate=rate,
        )
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors(include_context=False)) from error
    return db.lookup_season_status(filters)

@app.get("/lookup/episode_log")
def episode_log(season_status_id:int = None, get_episode:int = None,title:str = None, watch_date: date | None = None):
    filters = EpisodeFilters(
        season_status_id=season_status_id, episode=get_episode, episode_title=title, watch_date=watch_date,
    )
    return db.lookup_episode_log(filters)

@app.get("/anime/resolve")
def anime(title:str, get_season:str = None, get_episode:int = None):
    return db.lookup_anime_resolve(AnimeResolveQuery(title=title, type=get_season, episode=get_episode))

@app.get("/season/resolve")
def season(season_id):
    return db.lookup_season_resolve(season_id)

@app.get("/episode/resolve")
def episode(episode_id):
    return db.lookup_episode_resolve(episode_id)

# --------------------------------------others----------------------------------------------------
@app.get("/count/status")
def count(status:Annotated[StatusType,Query(...)]):
    res = db.count_status(status)
    return {status: res}

@app.get("/count/watched_episodes")
def count():
    res = db.count_watched_episode()
    return {"watched_episodes": res}

@app.get("/count/episodes")
def count(anime_id:int, season_status_id:int = None):
    query = EpisodeCountQuery(anime_id=anime_id, season_status_id=season_status_id)
    res = db.count_watched_episode(query)
    total = db.count_total_episodes(query)
    return {"anime_id":anime_id,
            "season_status_id": season_status_id,
            "total_episodes": total,
            "watched_episodes": res}

@app.get("/lookup/seasonal_anime")
def lookup_seasonal_anime(
    year: int, season: str | None = None,
    page: Annotated[int | None, Query(ge=1)] = None,
    ids_only: bool = False,
):
    try:
        return project.anilist_request.seasonal_anime(year, season, page, ids_only=ids_only)
    except (RequestException, ValueError, KeyError) as error:
        raise HTTPException(status_code=502, detail="Unable to load AniList season") from error


@app.post("/lookup/anime_chinese_titles")
def lookup_anime_chinese_titles(
    entries: Annotated[list[AnimeTitleLookup], Body(min_length=1, max_length=50)],
    source: Literal["wikidata", "bangumi"] | None = None,
):
    if source == "bangumi":
        with ThreadPoolExecutor(max_workers=4) as executor:
            titles = executor.map(
                project.anilist_request.get_bangumi_chinese_title,
                (entry.native for entry in entries),
            )
            return {entry.id: title for entry, title in zip(entries, titles) if title}

    try:
        if source == "wikidata":
            return get_chinese_titles(list(dict.fromkeys(entry.id for entry in entries)))
        animes = [{"id": entry.id, "title": {"native": entry.native}} for entry in entries]
        translated = project.anilist_request.get_anime_chinese(animes)
    except RequestException as error:
        raise HTTPException(status_code=502, detail="Unable to load Chinese titles") from error
    return {
        anime["id"]: anime["title"]["chinese"]
        for anime in translated if anime["title"].get("chinese")
    }

@app.get("/lookup/anime_external_cn")
def lookup_anime_external_chinese(
    title: str,
    year: Annotated[int | None, Query(ge=1, le=9998)] = None,
    season: Literal["WINTER", "SPRING", "SUMMER", "FALL"] | None = None,
):
    if season and year is None:
        raise HTTPException(status_code=422, detail="A season filter requires a year")
    return SearchAnimeService().search_title_chinese(title, year=year, season=season)

@app.get("/lookup/anime_external_jp")
def lookup_anime_external_japanese(anime, year_date):
    try:
        return SearchAnimeService().search_title_japanese(anime, year_date)
    except RequestException as error:
        if error.response is not None and error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="AniList 查詢頻率過高，請稍後收合並重新展開。",
            ) from error
        raise HTTPException(
            status_code=502,
            detail="AniList 暫時無法查詢，請稍後重試。",
        ) from error

@app.get("/lookup/pick_anime")
def lookup_pick_anime(anilist_id:int):
    return SearchAnimeService().search_quel(anilist_id, include_chinese=False)

@app.get("/lookup/anime_artwork")
def lookup_anime_artwork(
    anilist_ids: Annotated[list[int], Query(min_length=1, max_length=50)],
):
    try:
        return project.anilist_request.anime_artwork(list(dict.fromkeys(anilist_ids)))
    except (RequestException, ValueError, KeyError, TypeError) as error:
        raise HTTPException(status_code=502, detail="Unable to load AniList artwork") from error

@app.post("/store_anime")
def store_anime(anilist_id:int):
    collection = SearchAnimeService().search_quel(anilist_id)
    return StoreAnimeService(db).save_collection(collection)

@app.post("/update_missing_season_info")
def update_missing_season_info():
    missing_info = db.lookup_missing_season_info()
    source_ids = {season.id: season.anilist_id for season in missing_info}

    new_info = SearchAnimeService().update_missing_season_info(missing_info)
    res = []
    with db.get_connection(immediate=True) as conn:
        # A user or another tab may have filled these fields during the AniList requests.
        current = db.lookup_missing_season_info(connection=conn) if new_info else []
        seasons = {season.id: season for season in current}
        for data in new_info:
            season = seasons.get(data.id)
            if not season or season.anilist_id != source_ids.get(data.id):
                continue
            updates = {
                field: value for field, value in data.model_dump(
                    include={"season_title", "air_year", "air_season", "total_episodes"},
                    exclude_unset=True, exclude_none=True,
                ).items() if getattr(season, field) in (None, "")
            }
            if not updates:
                continue
            patch = SeasonStatusUpdate(id=data.id, **updates)
            if not db.season_status_update(patch, connection=conn):
                raise RuntimeError("Failed to update season")
            res.append({
                "id": data.id,
                "anime_title": season.anime_title,
                "season_title": patch.season_title or season.season_title or season.season_title_jp or season.season_title_en,
                "updates": updates,
            })
        if res:
            if not db.insert_update_report(UpdateReport(type="update",content=res), connection=conn):
                raise RuntimeError("Failed to save update report")
        if not db.update_app_setting_check(col="last_update_check",connection=conn):
            raise RuntimeError("Failed to update last check")

    return res

@app.post("/update_new_season")
def update_new_season():
    blacklist = db.get_sequel_blacklist()
    in_db = db.get_all_anilist_id()
    candidate = db.get_all_anilist_id_candidate()
    response = SearchAnimeService().reverse_search_sequel(in_db=in_db,
                                                        candidate=candidate,
                                                        blacklist=blacklist)
    if response:
        series = db.get_series_titles()
        entries = [{"id": row["id"], "title": {"native": row["title_jp"]}} for row in response]
        try:
            project.anilist_request.get_anime_chinese(entries)
        except RequestException:
            pass
        for row, entry in zip(response, entries):
            row["anime_title"] = series.get(row["anime_id"])
            row["title"] = entry["title"].get("chinese") or row.get("title")
    with db.get_connection(immediate=True) as conn:
        if response:
            if not db.insert_update_report(UpdateReport(type="new",content=response), connection=conn):
                raise RuntimeError("Failed to save update report")
        if not db.update_app_setting_check(col="last_new_check",connection=conn):
            raise RuntimeError("Failed to update last check")
    return response

class SequelSelection(BaseModel):
    selected: set[int]
    blacklist: set[int]


@app.post("/update_report/{report_id}/apply")
def apply_sequel_report(report_id: int, choices: SequelSelection):
    with db.get_connection(immediate=True) as conn:
        report = db.get_update_report(report_id, connection=conn)
        if report is None or report["type"] != "new":
            raise HTTPException(404, "Report already handled or unavailable")
        items = {row["id"]: row for row in report["content"]}
        if choices.selected & choices.blacklist or not (choices.selected | choices.blacklist) <= items.keys():
            raise HTTPException(422, "Invalid sequel selection")

        existing = db.get_all_anilist_id(connection=conn)
        blocked = set(db.get_sequel_blacklist(connection=conn))
        added = ignored = 0
        for media_id in choices.selected - blocked - existing.keys():
            row = items[media_id]
            if row["anime_id"] not in existing.values():
                raise HTTPException(409, "Series no longer in library")
            season = SeasonStatus.from_anilist(AniListSeasonData.model_validate(row), row["anime_id"])
            saved, _ = db.season_status_get_or_create(season, connection=conn)
            if not saved:
                raise HTTPException(409, "Season could not be saved")
            added += 1
        for media_id in choices.blacklist - blocked - existing.keys():
            db.insert_sequel_blacklist(media_id, connection=conn)
            ignored += 1
        db.delete_update_report(report_id, connection=conn)
    return {"added": added, "blocked": ignored}


@app.get("/app_setting")
def app_setting():
    return db.get_app_setting()

@app.patch("/app_setting")
def patch_app_setting(data: AppSettingUpdate):
    return db.update_app_setting_frequency(data)

@app.get("/update_report")
def update_report():
    reports = db.get_update_report()
    missing = [row for report in reports if report["type"] == "new"
               for row in report["content"] if not row.get("anime_title")]
    if missing:
        series = db.get_series_titles()
        for row in missing:
            row["anime_title"] = series.get(row["anime_id"])
    return reports

@app.delete("/update_report/{report_id}")
def delete_update_report(report_id:int):
    return db.delete_update_report(report_id)

@app.post("/blacklist")
def insert_blacklist(anilist_id):
    return db.insert_sequel_blacklist(anilist_id)

@app.delete("/delete_blacklist/{anilist_id}")
def delete_blacklist(anilist_id):
    return db.remove_sequel_blacklist(anilist_id)


#-----------------staticfiles---------------------------------------
class FrontendFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        url_path = scope["path"]
        if url_path in ("/", "/index.html") or (url_path.startswith("/js/") and url_path.endswith(".js")):
            response.headers["Cache-Control"] = "no-cache"
        return response


app.mount("/", FrontendFiles(directory=Path(__file__).resolve().parents[1] / "frontEnd", html=True))
