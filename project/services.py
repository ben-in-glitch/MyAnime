
from collections import deque
from datetime import date
import time
import re

if __package__:
    from . import anilist_request as ar
    from . import bangumi_request as br
    from .model import Anime, AniListSeasonData, AnimeUpdate, SeasonStatus,SeasonStatusUpdate,SeasonWithAnimeTitle
else:
    import anilist_request as ar
    import bangumi_request as br
    from model import Anime, AniListSeasonData, AnimeUpdate, SeasonStatus,SeasonStatusUpdate,SeasonWithAnimeTitle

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

    def update_missing_season_info(self, animes:list[SeasonStatus])-> list[SeasonStatusUpdate]:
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
    from db import AnimeDB
    d = AnimeDB()
    m = d.lookup_missing_season_info()
    service = SearchAnimeService()
    res = service.update_missing_season_info(m)
    print(res)

    print(len(m))
    
