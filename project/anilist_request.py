import requests
from .wikidata_request import get_chinese_titles
from .bangumi_request import bangumi_search_anime

URL = "https://graphql.anilist.co"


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
        anilist_ids = [anime["id"] for anime in res]
        chinese_titles = get_chinese_titles(anilist_ids)
        for anime in res:
            anime_id = anime["id"]
            if anime_id in chinese_titles:
                anime["title"]["chinese"] = chinese_titles.get(anime_id)
            else:
                bangumi_results = bangumi_search_anime(anime["title"]["native"], limit=1)
                anime["title"]["chinese"] = bangumi_results[0].get("name_cn")


        return res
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



if __name__ == "__main__":
    # Example usage
    year = 2026
    season = "FALL"
    print(seasonal_anime(year, season))
