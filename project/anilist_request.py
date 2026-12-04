import requests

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


def seasonal_anime(year, season):
    query = """
    query ($year: Int, $season: MediaSeason) {
      Page(page: 1, perPage: 50) {
        media(type: ANIME, seasonYear: $year, season: $season) {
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
    variables = {"year": year, "season": season}
    response = requests.post(URL, json={"query": query, "variables": variables})
    if response.status_code == 200:
        res = response.json()["data"]["Page"]["media"] 
        
        return get_anime_chinese(res)
    else:
        raise Exception(f"Query failed with status code {response.status_code}: {response.text}")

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
    response = requests.post(URL, json={"query": query, "variables": variables})
    if response.status_code == 200:
        return response.json()["data"]["Page"]["media"] 
    
    else:
        raise Exception(f"Query failed with status code {response.status_code}: {response.text}")

def search_anime_by_id(anilist_id):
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
    return get_anime_chinese([anime])


def get_anime_chinese(animes:list[dict]):
    anilist_ids = [anime["id"] for anime in animes]
    chinese_titles = get_chinese_titles(anilist_ids)
    for anime in animes:
        anime_id = anime["id"]
        if anime_id in chinese_titles:
            anime["title"]["chinese"] = chinese_titles.get(anime_id)
        else:
            bangumi_results = bangumi_search_anime(anime["title"]["native"], limit=5)
            anime["title"]["chinese"] = bangumi_results[0].get("name_cn") if bangumi_results else None

    return animes

if __name__ == "__main__":
  a = search_anime("鬼滅")
  #res = search_anime_by_id(356774)
  print(a)
