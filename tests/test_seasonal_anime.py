import unittest
from unittest.mock import patch

from project.main import lookup_seasonal_anime


class SeasonalAnimeTests(unittest.TestCase):
    @patch("project.anilist_request.requests.post")
    def test_page_probe_uses_same_filters_without_details(self, post):
        post.return_value.json.return_value = {
            "data": {"Page": {"media": [{"id": 42}], "pageInfo": {"hasNextPage": False}}}
        }
        result = lookup_seasonal_anime(2025, "SPRING", 4, ids_only=True)
        body = post.call_args.kwargs["json"]
        self.assertEqual(body["variables"], {"year": 2025, "season": "SPRING", "page": 4})
        self.assertIn("perPage: 50", body["query"])
        self.assertNotIn("title", body["query"])
        self.assertEqual(result, {"media": [{"id": 42}], "hasNextPage": False})

    @patch("project.anilist_request.requests.post")
    def test_year_and_optional_season_filters(self, post):
        post.return_value.json.return_value = {
            "data": {"Page": {"media": [], "pageInfo": {"hasNextPage": True}}}
        }
        result = lookup_seasonal_anime(year=2025, page=2)
        self.assertEqual(post.call_args.kwargs["json"]["variables"], {"year": 2025, "page": 2})
        self.assertEqual(result, {"media": [], "hasNextPage": True})

        lookup_seasonal_anime(year=2025, season="SPRING", page=1)
        self.assertEqual(
            post.call_args.kwargs["json"]["variables"],
            {"year": 2025, "season": "SPRING", "page": 1},
        )
