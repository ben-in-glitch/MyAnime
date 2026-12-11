import requests, time
from unicodedata import normalize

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

def _search_names(anime):
    yield anime.get("name")
    yield anime.get("name_cn")
    for entry in anime.get("infobox") or []:
        if entry.get("key") not in ("别名", "別名"):
            continue
        value = entry.get("value")
        if isinstance(value, str):
            yield value
        elif isinstance(value, list):
            yield from (alias.get("v") for alias in value)


def bangumi_search_anime(
    keyword: str,
    limit: int = 15,
    *,
    year: int | None = None,
    season: str | None = None,
    include_related: bool = False,
):

    payload = {
        "keyword": keyword,
        "filter": {
            "type": [2]
        }
    }
    if season and year is None:
        raise ValueError("A season filter requires a year")
    if year is not None:
        month = SEASONS[season][0] if season else 1
        next_month = month + 3 if season else 13
        end_year, end_month = (year + 1, 1) if next_month == 13 else (year, next_month)
        payload["filter"]["air_date"] = [
            f">={year:04d}-{month:02d}-01",
            f"<{end_year:04d}-{end_month:02d}-01",
        ]

    from opencc import OpenCC
    cc = OpenCC("s2twp")
    search_keywords = [keyword]
    has_kana = any(
        "\u3040" <= character <= "\u30ff"
        or "\u31f0" <= character <= "\u31ff"
        for character in keyword
    )
    if not has_kana:
        simplified = OpenCC("t2s").convert(keyword)
        if simplified != keyword:
            search_keywords = [simplified, keyword]

    results_by_id = {}
    for search_keyword in search_keywords:
        query_payload = {**payload, "keyword": search_keyword}
        response = requests.post(
            f"{URL}/v0/search/subjects",
            params={"limit": limit},
            json=query_payload,
            headers=HEADERS,
            timeout=10,
        )
        response.raise_for_status()
        for anime in response.json().get("data") or []:
            results_by_id.setdefault(anime["id"], anime)

    results = list(results_by_id.values())
    for anime in results:
        if anime.get("name_cn"):
            anime["name_cn"] = cc.convert(anime["name_cn"])

    if not include_related:
        return [
            anime for anime in results
            if anime.get("name_cn") and (keyword in anime["name_cn"] or keyword in anime["name"])
        ]

    def normalized(value):
        return " ".join(cc.convert(normalize("NFKC", value)).casefold().split())

    query = normalized(keyword)

    def relevance(anime):
        names = [normalized(name) for name in _search_names(anime) if name]
        if query and query in names:
            return 0
        if query and any(query in name for name in names):
            return 1
        return 2

    return sorted(results, key=relevance)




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
    r = bangumi_search_anime("CLANNAD")
    for i in r:
        print(i["name_cn"],i["name"],i["id"])
        print(i)
    # start = time.time()
    # r = get_seasonal_anime(2026,"SUMMER")
    # for i in r:
    #     print(i["name_cn"],i["name"],i["id"])
    #     print(i)
    # end = time.time()
    # print("processing_time", end-start)
