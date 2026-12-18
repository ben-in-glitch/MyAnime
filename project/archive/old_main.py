"""Legacy endpoints for reference. The active FastAPI app does not include this router."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from ..model import EpisodeFilters, SeasonFilters, WatchStatus
from ..services import SearchAnimeService, StoreAnimeService
from .old_db import LegacyAnimeDB
from .old_model import AnimeResolveQuery, EpisodeCountQuery

router = APIRouter()
db = LegacyAnimeDB()


#-------- Library lookup and resolution -------------------------------
@router.get("/lookup/anime")
def lookup_anime(title=""):
    return db.lookup_anime(title)


@router.get("/anime/{anime_id:int}")
def list_seasons(anime_id: int):
    return db.lookup_season_status(SeasonFilters(anime_id=anime_id))


@router.get("/lookup/episode_log")
def lookup_episode_logs(season_status_id:int = None, get_episode:int = None,title:str = None, watch_date: date | None = None):
    filters = EpisodeFilters(
        season_status_id=season_status_id, episode=get_episode, episode_title=title, watch_date=watch_date,
    )
    return db.lookup_episode_log(filters)


@router.get("/anime/resolve")
def resolve_anime(title:str, get_season:str = None, get_episode:int = None):
    return db.lookup_anime_resolve(AnimeResolveQuery(title=title, type=get_season, episode=get_episode))


@router.get("/episode/resolve")
def resolve_episode(episode_id):
    return db.lookup_episode_resolve(episode_id)


#-------- Library statistics -------------------------------
@router.get("/count/status")
def count_by_status(status:Annotated[WatchStatus,Query(...)]):
    res = db.count_status(status)
    return {status: res}


@router.get("/count/watched_episodes")
def count_watched_episodes():
    res = db.count_watched_episode()
    return {"watched_episodes": res}


@router.get("/count/episodes")
def count_episodes(anime_id:int, season_status_id:int = None):
    query = EpisodeCountQuery(anime_id=anime_id, season_status_id=season_status_id)
    res = db.count_watched_episode(query)
    total = db.count_total_episodes(query)
    return {"anime_id":anime_id,
            "season_status_id": season_status_id,
            "total_episodes": total,
            "watched_episodes": res}


#-------- Full series import -------------------------------
@router.post("/store_anime")
def store_anime(anilist_id:int):
    collection = SearchAnimeService().search_quel(anilist_id)
    return StoreAnimeService(db).save_collection(collection)
