from datetime import datetime

from fastapi import HTTPException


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
        if len(kwargs["title"]) > 50:
            raise HTTPException(status_code=400,detail="Too long title")
    if "title_jp" in kwargs:
        if kwargs["title_jp"] and len(kwargs["title_jp"]) > 50:
            raise HTTPException(status_code=400,detail="Too long title")
    if "season_title" in kwargs:
        if kwargs["season_title"] and len(kwargs["season_title"]) > 50:
            raise HTTPException(status_code=400,detail="Too long title")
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
