import requests, time

if __package__:
    from .wikidata_request import get_chinese_titles
    from .bangumi_request import bangumi_search_anime
else:
    from wikidata_request import get_chinese_titles
    from bangumi_request import bangumi_search_anime

URL = "https://graphql.anilist.co"


def anime_artwork(anilist_ids):
    query = """
    query ($ids: [Int]) {
      Page(page: 1, perPage: 50) {
        media(id_in: $ids, type: ANIME) {
          id
          bannerImage
          coverImage { extraLarge large medium }
        }
      }
    }
    """
    response = requests.post(
        URL, json={"query": query, "variables": {"ids": anilist_ids}}, timeout=10
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("errors"):
        raise ValueError("AniList returned an artwork query error")
    return payload["data"]["Page"]["media"]


def seasonal_anime(year, season=None, page=None, *, ids_only=False):
    query = """
    query ($year: Int, $season: MediaSeason, $page: Int!) {
      Page(page: $page, perPage: 50) {
        pageInfo { hasNextPage }
        media(
          type: ANIME
          seasonYear: $year
          season: $season
          countryOfOrigin_not_in: ["CN"]
        ) {
          id
          __DETAIL_FIELDS__
        }
      }
    }
    """
    details = """
          title {
            romaji
            english
            native
          }
          seasonYear
          season
          episodes
          status
          genres
          bannerImage
          coverImage { extraLarge large medium }
          relations {
            edges {
                relationType
                node {
                    id
                    type
                    format
                    title {
                        english
                        native
                        romaji
                    }
                }
            }
          }
    """
    query = query.replace("__DETAIL_FIELDS__", "" if ids_only else details)
    variables = {"year": year, "page": page if page is not None else 1}
    if season:
        variables["season"] = season
    response = requests.post(URL, json={"query": query, "variables": variables}, timeout=15)
    response.raise_for_status()
    payload = response.json()
    if payload.get("errors"):
        raise ValueError("AniList returned a seasonal query error")
    result = payload["data"]["Page"]
    if page is None:
        return result["media"]
    return {"media": result["media"], "hasNextPage": result["pageInfo"]["hasNextPage"]}

def search_anime(title):
    query = """
    query ($search: String) {
      Page(page: 1, perPage: 10) {
        media(type: ANIME, search: $search) {
          id
          title {
            romaji
            english
            native
          }
          seasonYear
          season
          episodes
          status
          type
          format
          genres
          bannerImage
          coverImage { extraLarge large medium }
          relations {
            edges {
                relationType
                node {
                    id
                    type
                    format
                    title {
                        english
                        native
                        romaji
                    }
                }
            }
          }
        }
      }
    }
    """
    variables = {"search": title}
    response = requests.post(URL, json={"query": query, "variables": variables}, timeout=15)
    response.raise_for_status()
    return response.json()["data"]["Page"]["media"]

def search_anime_by_id(anilist_id, *, include_chinese=True):
    query = """
    query ($id: Int!) {
        Media(id: $id, type: ANIME) {
          id
          title {
            romaji
            english
            native
          }
          seasonYear
          season
          episodes
          status
          format
          type
          genres
          bannerImage
          coverImage { extraLarge large medium }
          relations {
            edges {
                relationType
                node {
                    id
                    type
                    format
                    title {
                        english
                        native
                        romaji
                    }
                }
            }
          }
        }
    }
    """
    if isinstance(anilist_id, str):
        anilist_id = int(anilist_id)
    variables = {"id": anilist_id}
    response = requests.post(URL, json={"query": query, "variables": variables}, timeout=15)
    if response.status_code == 404:
        return None
    response.raise_for_status()
    payload = response.json()
    if payload.get("errors"):
        raise RuntimeError(f"AniList query failed: {payload['errors']}")

    anime = payload["data"]["Media"]
    if anime is None:
        return None
    return get_anime_chinese([anime]) if include_chinese else [anime]


def get_bangumi_chinese_title(native: str | None):
    if not native:
        return None
    try:
        matches = bangumi_search_anime(native, limit=5)
    except requests.RequestException:
        return None
    return matches[0].get("name_cn") if matches else None


def get_anime_chinese(animes:list[dict]):
    anilist_ids = [anime["id"] for anime in animes]
    chinese_titles = get_chinese_titles(anilist_ids)
    for anime in animes:
        anime_id = anime["id"]
        if anime_id in chinese_titles:
            anime["title"]["chinese"] = chinese_titles.get(anime_id)
        elif anime["title"].get("native"):
            anime["title"]["chinese"] = get_bangumi_chinese_title(anime["title"]["native"])

    return animes

if __name__ == "__main__":
  a = search_anime("無職転生 ～異世界行ったら本気だす～ 第2クール")
  #res = search_anime_by_id(356774)
  for i in a:
      print(i["id"])
    # start = time.time()
    # r = seasonal_anime(2026,"SUMMER")
    # for i in r :
    #     print(r)
    # end = time.time()
    # print("processing time", end-start)


