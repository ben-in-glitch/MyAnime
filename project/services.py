import re
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from typing import Literal

from requests import RequestException

if __package__:
    from . import anilist_request as ar
    from . import bangumi_request as br
    from .model import (
        AniListSeasonData,
        Anime,
        AnimeTitleLookup,
        AnimeUpdate,
        SeasonStatus,
        SeasonStatusUpdate,
        SequelSelection,
        UpdateReport,
    )
    from .wikidata_request import get_chinese_titles
else:
    import anilist_request as ar
    import bangumi_request as br
    from model import (
        AniListSeasonData,
        Anime,
        AnimeTitleLookup,
        AnimeUpdate,
        SeasonStatus,
        SeasonStatusUpdate,
        SequelSelection,
        UpdateReport,
    )
    from wikidata_request import get_chinese_titles


#-------- Anime search and title lookup --------------------------------
class SearchAnimeService:
    def __init__(self):
        self.keyword = None
        self.keyword_jp = None
        self.keyword_en = None
        self.collection = deque()
    def search_title_chinese(self, keyword, *, year=None, season=None):
        self.keyword = keyword
        res = []
        bangumi_result = br.bangumi_search_anime(
            self.keyword, year=year, season=season, include_related=True
        )
        for anime in bangumi_result:
            res.append(
                {"id":anime["id"],
                 "name_cn":anime.get("name_cn"),
                 "name":anime["name"],
                 "image":anime.get("images"),
                 "date":anime.get("date"),
                 "eps":anime.get("eps")})
        
        return res

    def search_title_japanese(self, title, year_date):
        self.keyword_jp = title
        candidates = ar.search_anime(self.keyword_jp)
        if not candidates:
            # Some Bangumi titles append a katakana reading to a Latin title.
            annotated = re.fullmatch(
                r"([A-Za-z0-9][\x20-\x7e]*?)\s+[-－–—]\s*[ァ-ヺー・\s]+[-－–—]",
                title.strip(),
            )
            if annotated:
                candidates = ar.search_anime(annotated[1].strip())

        try:
            air_date = date.fromisoformat(year_date or "")
        except ValueError:
            return None, candidates

        matches = [
            anime for anime in candidates
            if anime.get("seasonYear") == air_date.year
        ]

        if len(matches) > 1:
            seasons = ("WINTER", "SPRING", "SUMMER", "FALL")
            season = seasons[(air_date.month - 1) // 3]
            matches = [anime for anime in matches if anime.get("season") == season]

        match = matches[0] if matches else None
        others = [anime for anime in candidates if anime is not match]
        return match, others

    def search_quel(self, anilist_id, *, include_chinese=True):
        seen = set()
        collection = deque()

        def visit(media_id):
            if media_id in seen:
                return
            seen.add(media_id)

            anime = ar.search_anime_by_id(media_id, include_chinese=include_chinese)
            if anime is None:
                return False
            else:
                anime = anime[0]

            edges = anime.get("relations", {}).get("edges", [])
            for edge in edges:
                if edge["relationType"] == "PREQUEL" and edge["node"]["type"] == "ANIME":
                    visit(edge["node"]["id"])

            collection.append({
                "id": anime["id"],
                "title": anime["title"].get("chinese",None),
                "title_jp": anime["title"]["native"],
                "title_en": anime["title"]["english"],
                "seasonYear": anime["seasonYear"],
                "season": anime["season"],
                "episodes": anime["episodes"],
                "status": anime["status"],
                "type": anime["type"],
                "format": anime["format"],
                "genres": anime["genres"],
                "coverImage": anime.get("coverImage")
            })

            for edge in edges:
                if edge["relationType"] == "SEQUEL" and edge["node"]["type"] == "ANIME":
                    visit(edge["node"]["id"])

        visit(int(anilist_id))
        self.collection.clear()
        self.collection.extend(collection)

        return self.collection

    def reverse_search_sequel(self, in_db: dict,candidate:dict, *, blacklist: list):
        t_day = date.today()
        quarter = (t_day.month - 1) // 3
        seasons = ("WINTER", "SPRING", "SUMMER", "FALL")

        params = []

        for offset in range(-1, 3):
            year_offset, index = divmod(quarter + offset, 4)
            params.append((t_day.year + year_offset, seasons[index]))

        collection = []
        seen = set(in_db) | set(blacklist)
        next_request = 0
        for year, season in params:
            page = 1
            while True:
                delay = next_request - time.monotonic()
                if delay > 0:
                    time.sleep(delay)
                next_request = time.monotonic() + 2.1
                response = ar.seasonal_anime(year,season,page=page)

                for anime in response.get("media"):
                    if anime["id"] in seen:
                        continue
                    edges = anime.get("relations", {}).get("edges", [])
                    for edge in edges:
                        if edge["relationType"] == "PREQUEL" and edge["node"]["type"] == "ANIME" and edge["node"]["id"] in candidate:
                            collection.append({"id": anime["id"],
                                                "anime_id": candidate.get(edge["node"]["id"]),
                                                "title": anime["title"].get("chinese",None),
                                                "title_jp": anime["title"]["native"],
                                                "title_en": anime["title"]["english"],
                                                "seasonYear": anime["seasonYear"],
                                                "season": anime["season"],
                                                "episodes": anime["episodes"],
                                                "status": anime["status"],
                                                "type": anime["type"],
                                                "format": anime["format"],
                                                "genres": anime["genres"],
                                                "coverImage": anime.get("coverImage")
                                            })
                            seen.add(anime["id"])
                            break
                if not response["hasNextPage"]:
                    break
                page += 1

        return collection

    def lookup_chinese_titles(
        self,
        entries: list[AnimeTitleLookup],
        source: Literal["wikidata", "bangumi"] | None = None,
    ) -> dict[int, str]:
        if source == "bangumi":
            with ThreadPoolExecutor(max_workers=4) as executor:
                titles = executor.map(ar.get_bangumi_chinese_title, (entry.native for entry in entries))
                return {entry.id: title for entry, title in zip(entries, titles) if title}
        if source == "wikidata":
            return get_chinese_titles(list(dict.fromkeys(entry.id for entry in entries)))

        animes = [{"id": entry.id, "title": {"native": entry.native}} for entry in entries]
        return {
            anime["id"]: anime["title"]["chinese"]
            for anime in ar.get_anime_chinese(animes) if anime["title"].get("chinese")
        }


#-------- Season updates and reports -----------------------------------
class ReportUnavailable(Exception):
    """The sequel report is missing or has already been processed."""


class InvalidSequelSelection(Exception):
    """The submitted choices overlap or include items outside the report."""


class SeasonConflict(Exception):
    """The library changed before the selected season could be saved."""


class SeasonUpdateService:
    def __init__(self, db):
        self.db = db
        self.search = SearchAnimeService()

    def _record_check(self, kind: Literal["update", "new"], rows: list[dict], conn):
        if rows:
            report = UpdateReport(type=kind, content=rows)
            if not self.db.insert_update_report(report, connection=conn):
                raise RuntimeError("Failed to save update report")
        column = "last_update_check" if kind == "update" else "last_new_check"
        if not self.db.update_app_setting_check(col=column, connection=conn):
            raise RuntimeError("Failed to update last check")

    def _fetch_missing_details(self, animes: list[SeasonStatus]) -> list[SeasonStatusUpdate]:
        new_info = []
        for anime in animes:
            missing_title = not anime.season_title
            response = ar.search_anime_by_id(anime.anilist_id,include_chinese = missing_title)
            if not response:
                continue
            response = response[0]
            updates = {}
            if missing_title and response.get("title",{}).get("chinese"):
                updates["season_title"] = response["title"]["chinese"]
            if anime.air_year is None and response.get("seasonYear"):
                updates["air_year"] = response["seasonYear"]

            if not anime.air_season and response.get("season"):
                updates["air_season"] = response["season"].lower()

            if anime.total_episodes is None and response.get("episodes"):
                updates["total_episodes"] = response["episodes"]

            if not updates:
                continue

            new_info.append(SeasonStatusUpdate(id=anime.id,**updates))

        return new_info


    def update_missing_season_info(self):
        missing_info = self.db.lookup_missing_season_info()
        source_ids = {season.id: season.anilist_id for season in missing_info}

        new_info = self._fetch_missing_details(missing_info)
        res = []
        with self.db.get_connection(immediate=True) as conn:
            current = self.db.lookup_missing_season_info(connection=conn) if new_info else []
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
                if not self.db.season_status_update(patch, connection=conn):
                    raise RuntimeError("Failed to update season")
                res.append({
                    "id": data.id,
                    "anime_title": season.anime_title,
                    "season_title": patch.season_title or season.season_title or season.season_title_jp or season.season_title_en,
                    "updates": updates,
                })
            self._record_check("update", res, conn)
        return res

    def update_new_season(self):
        rows = self.search.reverse_search_sequel(
            in_db=self.db.get_all_anilist_id(),
            candidate=self.db.get_all_anilist_id_candidate(),
            blacklist=self.db.get_sequel_blacklist(),
        )
        if rows:
            series = self.db.get_series_titles()
            entries = [AnimeTitleLookup(id=row["id"], native=row["title_jp"]) for row in rows]
            try:
                titles = self.search.lookup_chinese_titles(entries)
            except RequestException:
                titles = {}
            for row in rows:
                row["anime_title"] = series.get(row["anime_id"])
                row["title"] = titles.get(row["id"]) or row.get("title")

        with self.db.get_connection(immediate=True) as conn:
            self._record_check("new", rows, conn)
        return rows

    def get_update_reports(self):
        reports = self.db.get_update_report()
        missing = [row for report in reports if report["type"] == "new"
                   for row in report["content"] if not row.get("anime_title")]
        if missing:
            series = self.db.get_series_titles()
            for row in missing:
                row["anime_title"] = series.get(row["anime_id"])
        return reports

    def apply_sequel_report(self, report_id: int, choices: SequelSelection):
        with self.db.get_connection(immediate=True) as conn:
            report = self.db.get_update_report(report_id, connection=conn)
            if report is None or report["type"] != "new":
                raise ReportUnavailable("Report already handled or unavailable")
            items = {row["id"]: row for row in report["content"]}
            if choices.selected & choices.blacklist or not (choices.selected | choices.blacklist) <= items.keys():
                raise InvalidSequelSelection("Invalid sequel selection")

            existing = self.db.get_all_anilist_id(connection=conn)
            blocked = set(self.db.get_sequel_blacklist(connection=conn))
            added = ignored = 0
            for media_id in choices.selected - blocked - existing.keys():
                row = items[media_id]
                if row["anime_id"] not in existing.values():
                    raise SeasonConflict("Series no longer in library")
                season = SeasonStatus.from_anilist(AniListSeasonData.model_validate(row), row["anime_id"])
                saved, _ = self.db.season_status_get_or_create(season, connection=conn)
                if not saved:
                    raise SeasonConflict("Season could not be saved")
                added += 1
            for media_id in choices.blacklist - blocked - existing.keys():
                self.db.insert_sequel_blacklist(media_id, connection=conn)
                ignored += 1
            if not self.db.delete_update_report(report_id, connection=conn):
                raise ReportUnavailable("Report already handled or unavailable")
        return {"added": added, "blocked": ignored}


#-------- Legacy import service (unused by the current frontend) -------
# Retained for the archived /store_anime route.
class StoreAnimeService:
    def __init__(self,db):
        self.db = db

    def save_collection(self,collection):
        if not collection:
            return False
        entries = [AniListSeasonData.model_validate(entry) for entry in collection]
        show = Anime.from_anilist(entries[0])

        with self.db.get_connection(immediate=True) as connection:
            for entry in entries:
                existing = self.db.is_anilist_id_existing(entry.id, connection=connection)
                if existing:
                    anime_id = existing[0]["anime_id"]
                    break
            else:
                _, anime_id = self.db.anime_get_or_create(show, connection=connection)

            self.db.anime_update(
                AnimeUpdate(id=anime_id, title_en=show.title_en),
                connection=connection,
            )
            for entry in entries:
                saved, _ = self.db.season_status_get_or_create(
                    SeasonStatus.from_anilist(entry, anime_id), connection=connection,
                )
                if not saved:
                    raise ValueError(f"AniList ID {entry.id} is already linked to another anime")
        return "Done"


if __name__ == "__main__":
    if __package__:
        from .db import AnimeDB
    else:
        from db import AnimeDB

    db = AnimeDB()
    missing = db.lookup_missing_season_info()
    print(SeasonUpdateService(db)._fetch_missing_details(missing))
    print(len(missing))
