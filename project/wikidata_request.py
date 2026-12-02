import requests

URL = "https://query.wikidata.org/sparql"


def get_chinese_titles(anilist_ids: list[int]):

    if not anilist_ids:
        return {}

    ids = " ".join(f'"{int(id)}"' for id in anilist_ids)

    query = f"""
    SELECT ?anilistId ?title WHERE {{
        VALUES ?anilistId {{ {ids} }}

        ?anime wdt:P8729 ?anilistId.
        ?anime rdfs:label ?title.

        FILTER(LANG(?title) IN ("zh-tw", "zh-hant", "zh"))
    }}
    """

    response = requests.get(
        URL,
        params={
            "query": query,
            "format": "json"
        },
        headers={
            "User-Agent": "MyAnime (https://github.com/ben-in-glitch/MyAnime.git)"
        },
        timeout=30
    )

    response.raise_for_status()

    results = response.json()["results"]["bindings"]

    titles = {}

    for language in ["zh-tw", "zh-hant", "zh"]:
        for result in results:

            anime_id = int(result["anilistId"]["value"])
            title = result["title"]["value"]
            lang = result["title"]["xml:lang"]

            if lang == language and anime_id not in titles:
                titles[anime_id] = title

    return titles

if __name__ == "__main__":
    pass