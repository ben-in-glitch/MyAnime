from collections import deque

if __package__:
    from . import anilist_request as ar
    from . import bangumi_request as br
    from . import utilities as util
else:
    import anilist_request as ar
    import bangumi_request as br
    import utilities as util

class SearchAnimeService:
    def __init__(self):
        self.keyword = None
        self.keyword_jp = None
        self.collection = deque()
    def search_title_chinese(self, keyword):
        self.keyword = keyword
        res = []
        bangumi_result = br.bangumi_search_anime(self.keyword)
        for anime in bangumi_result:
            res.append([anime["id"],anime["name_cn"],anime["name"]])
        
        return res

    def search_title_japanese(self, keyword):
        self.keyword_jp = keyword
        anilist_result = ar.search_anime(self.keyword_jp)
        return anilist_result

    def search_quel(self, anilist_id):
        seen = set()
        collection = deque()

        def visit(media_id):
            if media_id in seen:
                return
            seen.add(media_id)

            anime = ar.search_anime_by_id(media_id)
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
                "title": anime["title"]["chinese"],
                "title_jp": anime["title"]["native"],
                "seasonYear": anime["seasonYear"],
                "season": anime["season"],
                "episodes": anime["episodes"],
                "status": anime["status"],
                "type": anime["type"],
                "format": anime["format"],
                "genres": anime["genres"],
                "bannerImage": anime.get("bannerImage"),
                "coverImage": anime.get("coverImage"),
            })

            for edge in edges:
                if edge["relationType"] == "SEQUEL" and edge["node"]["type"] == "ANIME":
                    visit(edge["node"]["id"])

        visit(int(anilist_id))
        self.collection.clear()
        self.collection.extend(collection)

        return self.organise_anime()

    def organise_anime(self):
        if not self.collection:
            return None

        main_title = self.collection[0]["title"]

        for anime in self.collection:
            anime["subtitle"] = util.extract_subtitle(
                main_title, anime["title"]
            )


        return self.collection

class StoreAnimeService:
    def __init__(self,db):
        self.db = db

    def save_collection(self,collection):
        if not collection:
            return False
        title = collection[0]["title"]
        title_jp = collection[0]["title_jp"]

        for anime in collection:
            existing = self.db.is_anilist_id_existing(anime["id"])
            if existing:
                anime_id = existing[0]["anime_id"]
                break
        else:
            _, anime_id = self.db.anime_get_or_create(title =title, title_jp=title_jp)

        self.db.set_anime_banner(anime_id, collection[0].get("bannerImage"))
        for anime in collection:
            cover = anime.get("coverImage") or {}
            try:
                self.db.season_status_get_or_create(fk=anime_id,
                                            anilist_id=anime["id"],
                                            season=anime["format"],
                                            season_title = anime["subtitle"],
                                            total_episodes=anime["episodes"],
                                            air_year=anime["seasonYear"], 
                                            air_season=anime["season"],
                                            cover_image=cover.get("extraLarge") or cover.get("large") or cover.get("medium"))
            except Exception as e:
                print(e)
        return "Done"


            


if __name__ == "__main__":
    service = SearchAnimeService()
    res = service.search_quel(356774)
    print(res)
    
