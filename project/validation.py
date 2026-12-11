from datetime import date, datetime
from fastapi import HTTPException

from .model import NULLABLE_SEASON_FIELDS


MAX_SEASON_TITLE_LENGTH = 500


def clean_text(value):
    return None if value is None else str(value).strip()


def parse_int(value, field, *, default=None):
    if isinstance(value, str):
        value = value.strip()
    if value is None or value == "":
        if default is not None:
            return default
        raise HTTPException(status_code=400, detail=f"{field} is required")
    if isinstance(value, str):
        try:
            return int(value)
        except ValueError:
            pass
    elif type(value) is int:
        return value
    raise HTTPException(status_code=400, detail=f"{field} must be an integer")


def validate_input(**kwargs):
    if "title" in kwargs:
        if not kwargs["title"]:
            raise HTTPException(status_code=400, detail="Title is required")
        if len(kwargs["title"]) > 100:
            raise HTTPException(status_code=400,detail="Too long title")
    if "title_jp" in kwargs:
        if kwargs["title_jp"] and len(kwargs["title_jp"]) > 100:
            raise HTTPException(status_code=400,detail="Too long title")
    if "title_en" in kwargs:
        if kwargs["title_en"] and len(kwargs["title_en"]) > 100:
            raise HTTPException(status_code=400,detail="Too long title")
    if "season_title" in kwargs:
        if kwargs["season_title"] and len(kwargs["season_title"]) > MAX_SEASON_TITLE_LENGTH:
            raise HTTPException(status_code=400,detail="Too long title")
    for field in ("season_title_jp", "season_title_en"):
        if kwargs.get(field) and len(kwargs[field]) > 100:
            raise HTTPException(status_code=400, detail="Too long title")
    if "episode_title" in kwargs:
        if kwargs["episode_title"] and len(kwargs["episode_title"]) > 50:
            raise HTTPException(status_code=400,detail="Too long title")
    if "get_season" in kwargs:
        if not kwargs["get_season"] or len(kwargs["get_season"]) > 50:
            raise HTTPException(status_code=400, detail="Season out of range")
    if "air_year" in kwargs:
        if kwargs["air_year"] not in(None,"") and not (1900<int(kwargs["air_year"])<2999):
            raise HTTPException(status_code=400, detail="Invalid air_year")
    if "air_season" in kwargs:
        if kwargs["air_season"] and kwargs["air_season"] not in ("spring", "summer", "fall", "winter"):
            raise HTTPException(status_code=400, detail="Invalid air_season")
    if "rate" in kwargs:
        if kwargs["rate"] and kwargs["rate"] not in (-1,0,1,2,3,4,5):
            raise HTTPException(status_code=400, detail="Invalid rate")
    if "status" in kwargs:
        if kwargs["status"] and kwargs["status"] not in ("watching","plan","next","finished","quit"):
            raise HTTPException(status_code=400, detail="Invalid status")
    if "total_episodes" in kwargs:
        if not (0<kwargs["total_episodes"]<1000):
            raise HTTPException(status_code=400, detail="Total episodes out of range")
    if "episodes" in kwargs:
        if not (0<kwargs["episodes"]<1000):
            raise HTTPException(status_code=400, detail="Episodes out of range")
    if "watch_date" in kwargs:
        try:
            parsed = datetime.strptime(kwargs["watch_date"], "%Y-%m-%d")
        except ValueError:
            raise HTTPException(400, "Invalid date")
        if not (1900 <= parsed.year <= 2099):
            raise HTTPException(400, "Invalid date")


def anime_fields(body: dict, *, creating: bool):
    title = clean_text(body.get("title"))
    title_jp = clean_text(body.get("title_jp"))
    title_en = clean_text(body.get("title_en"))

    if creating or "title" in body:
        validate_input(title=title)
    validate_input(title_jp=title_jp, title_en=title_en)
    if creating:
        title_jp = title_jp or None
        title_en = title_en or None

    return {"title": title, "title_jp": title_jp, "title_en": title_en}


def season_fields(body: dict, *, creating: bool):
    season_type = clean_text(body.get("type", body.get("season")))
    status = clean_text(body.get("status")) or ("plan" if creating else None)
    season_title = clean_text(body.get("season_title"))
    season_title_jp = clean_text(body.get("season_title_jp")) or None
    season_title_en = clean_text(body.get("season_title_en")) or None
    air_year = clean_text(body.get("air_year"))
    air_season = clean_text(body.get("air_season"))
    if creating and air_season is None:
        air_season = ""
    cover_image = clean_text(body.get("cover_image")) or None

    total_episodes = None
    if "total_episodes" in body:
        total = body["total_episodes"]
        total_episodes = parse_int(total, "total_episodes") if clean_text(total) else None
    rate = None
    if creating or "rate" in body:
        rate = parse_int(body.get("rate"), "rate", default=-1)
    air_year = parse_int(air_year, "air_year") if air_year else None

    validate_input(
        status=status, season_title=season_title, season_title_jp=season_title_jp,
        season_title_en=season_title_en, air_year=air_year,
        air_season=air_season, rate=rate,
    )
    if creating or "type" in body or "season" in body:
        validate_input(get_season=season_type)
    if total_episodes is not None:
        validate_input(total_episodes=total_episodes)

    fields = {
        "type": season_type,
        "status": status,
        "season_title": season_title,
        "season_title_jp": season_title_jp,
        "season_title_en": season_title_en,
        "total_episodes": total_episodes,
        "air_year": air_year,
        "air_season": air_season,
        "rate": rate,
        "cover_image": cover_image,
    }
    if creating and body.get("anilist_id") is not None:
        anilist_id = parse_int(body["anilist_id"], "anilist_id")
        if not 0 < anilist_id <= 2**63 - 1:
            raise HTTPException(status_code=400, detail="Invalid anilist_id")
        fields["anilist_id"] = anilist_id
    return {
        key: value for key, value in fields.items()
        if value is not None or (key in NULLABLE_SEASON_FIELDS and key in body)
    }


def episode_fields(body: dict, *, creating: bool):
    episode = None
    if creating or "episode" in body:
        episode = parse_int(body.get("episode"), "episode")
        validate_input(episodes=episode)

    title = clean_text(body.get("episode_title", body.get("title")))
    watch_date_text = clean_text(body.get("watch_date"))
    if creating:
        title = title or str(episode)
        watch_date_text = watch_date_text or date.today().isoformat()

    validate_input(episode_title=title)
    watch_date = None
    if watch_date_text:
        validate_input(watch_date=watch_date_text)
        watch_date = datetime.strptime(watch_date_text, "%Y-%m-%d").date()

    return {"episode": episode, "episode_title": title, "watch_date": watch_date}
