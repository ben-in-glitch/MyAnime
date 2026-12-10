from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .db import AnimeDB
from fastapi import FastAPI, Query, Body, HTTPException
from pydantic import BaseModel
from requests import RequestException
from datetime import date
from fastapi.middleware.cors import CORSMiddleware
from typing import Annotated,Literal
from fastapi.staticfiles import StaticFiles
from .validation import clean_text, parse_int, validate_input

import project.anilist_request
from .services import SearchAnimeService, StoreAnimeService
from .wikidata_request import get_chinese_titles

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
def anime(body: dict = Body(...)):
    title = clean_text(body.get("title"))
    title_jp = clean_text(body.get("title_jp")) or None

    validate_input(title=title, title_jp=title_jp)

    add, anime_id = db.anime_get_or_create(title,title_jp)
    status = "anime created successfully" if add else f"{title} is already in your list"

    return {"status": status,
            "title": title,
            "title_jp": title_jp,
            "id":anime_id}


@app.patch("/anime/{anime_id}")
def anime(body: dict = Body(...)):
    anime_id = parse_int(body.get("anime_id"), "anime_id")
    title = clean_text(body.get("title"))
    title_jp = clean_text(body.get("title_jp"))

    validate_input(title=title, title_jp=title_jp)

    if db.anime_update(anime_id,title,title_jp):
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
def season_status(anime_id:int):
    return db.lookup_season_status(anime_id=anime_id)

@app.post("/anime/{anime_id}/seasons")
def season_status(body: dict = Body(...)):
    anime_id = parse_int(body.get("anime_id"), "anime_id")
    post_season = clean_text(body.get("season"))
    status = clean_text(body.get("status")) or "plan"
    season_title = clean_text(body.get("season_title"))
    total_episodes = parse_int(body.get("total_episodes"), "total_episodes", default=12)
    air_year = clean_text(body.get("air_year"))
    if air_year:
        air_year = parse_int(air_year, "air_year")
    air_season = clean_text(body.get("air_season"))
    rate = parse_int(body.get("rate"), "rate", default=-1)

    validate_input(get_season=post_season,status=status,season_title=season_title,total_episodes=total_episodes,air_year=air_year,air_season=air_season,rate=rate)

    add, season_status_id = db.season_status_get_or_create(anime_id,post_season,status,season_title,total_episodes,air_year,air_season,rate)
    status = "new season created successfully" if add else "failed to created new season"
    return {"res":add,
            "status": status}

@app.patch("/seasons/{season_status_id}")
def season_status(body: dict = Body(...)):
    season_status_id = parse_int(body.get("season_status_id"), "season_status_id")
    update_season = clean_text(body.get("season"))
    status = clean_text(body.get("status")) or None
    season_title = clean_text(body.get("season_title"))
    total_episodes = parse_int(body.get("total_episodes"), "total_episodes", default=12)
    air_year = clean_text(body.get("air_year"))
    if air_year:
        air_year = parse_int(air_year, "air_year")
    air_season = clean_text(body.get("air_season"))
    rate = parse_int(body.get("rate"), "rate", default=-1)

    validate_input(get_season=update_season,status=status,season_title=season_title,total_episodes=total_episodes,air_year=air_year,air_season=air_season,rate=rate)

    if db.season_status_update(
            pk=season_status_id,
            season=update_season,
            status=status,
            season_title=season_title,
            total_episodes=total_episodes,
            air_year=air_year,
            air_season=air_season,
            rate=rate
):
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
def episode_log(season_status_id:int):
    return db.lookup_episode_log(season_status_id)

@app.post("/seasons/{seasons_status_id}/episodes")
def episode_log(body: dict = Body(...)):
    season_status_id = parse_int(body.get("season_status_id"), "season_status_id")
    post_episode = parse_int(body.get("episode"), "episode")
    title = clean_text(body.get("title")) or str(post_episode)
    watch_date = clean_text(body.get("watch_date")) or date.today().isoformat()

    validate_input(episodes=post_episode,episode_title=title,watch_date=watch_date)

    add,episode_log_id = db.episode_log_get_or_create(season_status_id,post_episode,title,watch_date)
    db.update_status(season_status_id)
    status = "episode log added successfully" if add else "episode already exists"
    return {"res":add,
            "status": status,
            "episode_log_id": episode_log_id,
            "episode" : post_episode,
            "title": title,
            "watch_date": watch_date}


@app.patch("/episodes/{episode_id}")
def episode_log(body: dict = Body(...)):
    episode_id = parse_int(body.get("episode_id"), "episode_id")
    update_episode = parse_int(body.get("episode"), "episode")
    episode_title = clean_text(body.get("episode_title"))
    watch_date = clean_text(body.get("watch_date")) or date.today().isoformat()

    validate_input(episodes=update_episode,episode_title=episode_title,watch_date=watch_date)

    update = db.episode_log_update(pk=episode_id,episode=update_episode,episode_title=episode_title,watch_date=watch_date)
    status = "episode log updated successfully" if update else "failed to update episode log"
    return {
        "res": update,
        "status": status
    }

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
    
    return db.lookup_season_status(anime_id,get_season,status,season_title,total_episodes,air_year,air_season,rate)

@app.get("/lookup/episode_log")
def episode_log(season_status_id:int = None, get_episode:int = None,title:str = None, watch_date:str = None):
    return db.lookup_episode_log(season_status_id=season_status_id,episode=get_episode,episode_title=title,watch_date=watch_date)

@app.get("/anime/resolve")
def anime(title:str, get_season:str = None, get_episode:int = None):
    return db.lookup_anime_resolve(title,get_season,get_episode)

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
    res = db.count_watched_episode(anime_id,season_status_id)
    total = db.count_total_episodes(anime_id,season_status_id)
    return {"anime_id":anime_id,
            "season_status_id": season_status_id,
            "total_episodes": total,
            "watched_episodes": res}

@app.get("/lookup/seasonal_anime")
def lookup_seasonal_anime(year: int, season: str, page: Annotated[int | None, Query(ge=1)] = None):
    try:
        return project.anilist_request.seasonal_anime(year, season, page)
    except (RequestException, ValueError, KeyError) as error:
        raise HTTPException(status_code=502, detail="Unable to load AniList season") from error


class AnimeTitleLookup(BaseModel):
    id: int
    native: str | None = None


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
    return SearchAnimeService().search_title_japanese(anime,year_date)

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




#-----------------staticfiles---------------------------------------
app.mount("/", StaticFiles(directory=Path(__file__).resolve().parents[1] / "frontEnd", html=True))
