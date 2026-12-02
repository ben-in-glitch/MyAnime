import requests

URL = "https://api.bgm.tv"

HEADERS = {
    "User-Agent": "MyAnime (https://github.com/ben-in-glitch/MyAnime.git)"
}

SEASONS = {
    "WINTER": [1, 2, 3],
    "SPRING": [4, 5, 6],
    "SUMMER": [7, 8, 9],
    "FALL": [10, 11, 12]
}

def bangumi_search_anime(keyword: str, limit: int = 5):

    payload = {
        "keyword": keyword,
        "filter": {
            "type": [2]
        }
    }

    response = requests.post(
        f"{URL}/v0/search/subjects",
        params={"limit": limit},
        json=payload,
        headers=HEADERS,
        timeout=10
    )

    response.raise_for_status()
    from opencc import OpenCC
    cc = OpenCC("s2twp")
    res = response.json()["data"]
    for anime in res:
        if "name_cn" in anime and anime["name_cn"]:
            anime["name_cn"] = cc.convert(anime["name_cn"])

    return res




def get_seasonal_anime(year: int, season: str):

    animes = []

    for month in SEASONS[season.upper()]:

        offset = 0
        limit = 50

        while True:

            params = {
                "type": 2,
                "cat": 1,
                "year": year,
                "month": month,
                "sort": "date",
                "limit": limit,
                "offset": offset
            }

            response = requests.get(
                f"{URL}/v0/subjects",
                params=params,
                headers=HEADERS,
                timeout=15
            )

            response.raise_for_status()

            result = response.json()
            data = result["data"]
            for anime in data:
                if "name_cn" in anime and anime["name_cn"]:
                    from opencc import OpenCC
                    cc = OpenCC("s2twp")
                    anime["name_cn"] = cc.convert(anime["name_cn"])
            animes.extend(data)

            offset += len(data)

            if not data or offset >= result["total"]:
                break

    return animes

if __name__ == "__main__":
    # Example usage
    year = 2026
    season = "SUMMER"
    seasonal_anime = get_seasonal_anime(year, season)
    for anime in seasonal_anime:
        print(f"{anime['name']} ({anime['name_cn']}) (episodes: {anime['eps']})")
