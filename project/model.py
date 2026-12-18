from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, Field


WatchStatus = Literal["plan", "watching", "finished", "next", "quit"]
AirSeason = Literal["", "winter", "spring", "summer", "fall"]
Rating = Annotated[int, Field(ge=-1, le=5)]
NULLABLE_SEASON_FIELDS = ("air_year", "total_episodes", "season_title_jp", "season_title_en")


class AniListCoverImage(BaseModel):
    extraLarge: str | None = None
    large: str | None = None
    medium: str | None = None

    def preferred_url(self) -> str | None:
        return self.extraLarge or self.large or self.medium


class AniListSeasonData(BaseModel):
    """One entry returned by SearchAnimeService.search_quel."""

    id: int
    title: str | None = None
    title_jp: str | None = None
    title_en: str | None = None
    format: str | None = None
    episodes: int | None = None
    seasonYear: int | None = None
    season: Literal["WINTER", "SPRING", "SUMMER", "FALL"] | None = None
    coverImage: AniListCoverImage | None = None

    def preferred_title(self) -> str | None:
        return self.title or self.title_jp or self.title_en

    def cover_url(self) -> str | None:
        return self.coverImage.preferred_url() if self.coverImage else None


class Anime(BaseModel):
    id: int | None = None
    title: str
    title_jp: str | None = None
    title_en: str | None = None

    @classmethod
    def from_anilist(cls, first_season: AniListSeasonData) -> "Anime":
        return cls(
            title=first_season.preferred_title() or f"AniList {first_season.id}",
            title_jp=first_season.title_jp,
            title_en=first_season.title_en,
        )


class SeasonStatus(BaseModel):
    id: int | None = None
    anime_id: int
    anilist_id: int | None = None
    type: str | None = None
    status: WatchStatus = "plan"
    season_title: str | None = None
    season_title_jp: str | None = None
    season_title_en: str | None = None
    total_episodes: int | None = None
    air_year: int | None = None
    air_season: AirSeason | None = ""
    rate: Rating | None = -1
    cover_image: str | None = None

    @classmethod
    def from_anilist(cls, entry: AniListSeasonData, anime_id: int) -> "SeasonStatus":
        return cls(
            anime_id=anime_id,
            anilist_id=entry.id,
            type=entry.format,
            season_title=entry.preferred_title(),
            season_title_jp=entry.title_jp,
            season_title_en=entry.title_en,
            total_episodes=entry.episodes,
            air_year=entry.seasonYear,
            air_season=entry.season.lower() if entry.season else None,
            cover_image=entry.cover_url(),
        )


class SeasonWithAnimeTitle(SeasonStatus):
    anime_title: str | None = None


class EpisodeLog(BaseModel):
    id: int | None = None
    season_status_id: int
    episode: int
    episode_title: str
    watch_date: date | None = Field(
        default_factory=lambda: datetime.now(timezone.utc).date()
    )


class AnimeUpdate(BaseModel):
    id: int
    title: str | None = None
    title_jp: str | None = None
    title_en: str | None = None


class SeasonFilters(BaseModel):
    anime_id: int | None = None
    type: str | None = None
    status: WatchStatus | None = None
    season_title: str | None = None
    total_episodes: int | None = None
    air_year: int | None = None
    air_season: AirSeason | None = None
    rate: Rating | None = None


class SeasonStatusUpdate(SeasonFilters):
    id: int
    season_title_jp: str | None = None
    season_title_en: str | None = None
    cover_image: str | None = None


class EpisodeFilters(BaseModel):
    season_status_id: int | None = None
    episode: int | None = None
    episode_title: str | None = None
    watch_date: date | None = None


class EpisodeLogUpdate(EpisodeFilters):
    id: int


class AnimeTitleLookup(BaseModel):
    id: int
    native: str | None = None


class AnimeResolveQuery(BaseModel):
    title: str
    type: str | None = None
    episode: int | None = None


class SeasonWatchQuery(BaseModel):
    anime_id: int
    type: str


class EpisodeCountQuery(BaseModel):
    anime_id: int | None = None
    season_status_id: int | None = None

class AppSettingUpdate(BaseModel):
    frequency:Literal["NEVER", "MONTHLY", "QUARTERLY", "YEARLY"]

class UpdateReport(BaseModel):
    id:int | None = None
    type: Literal["update", "new"]
    created_at: datetime | None = None
    content: list[dict]


if __name__ == "__main__":
    a = SeasonFilters()
    print(a.model_dump(exclude_none=True))
