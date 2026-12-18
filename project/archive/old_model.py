"""Query models used only by the archived API."""

from pydantic import BaseModel


class AnimeResolveQuery(BaseModel):
    title: str
    type: str | None = None
    episode: int | None = None


class EpisodeCountQuery(BaseModel):
    anime_id: int | None = None
    season_status_id: int | None = None
