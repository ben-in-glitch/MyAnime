import unittest
from unittest.mock import Mock, patch

from fastapi import HTTPException
from requests import HTTPError, RequestException

from project.anilist_request import search_anime
from project.main import lookup_anime_external_japanese


class AniListMatchingTests(unittest.TestCase):
    def test_search_anime_raises_upstream_rate_limit(self):
        response = Mock()
        response.raise_for_status.side_effect = HTTPError(
            response=Mock(status_code=429)
        )

        with patch("project.anilist_request.requests.post", return_value=response):
            with self.assertRaises(HTTPError):
                search_anime("ぼっち・ざ・ろっく！")

    def test_lookup_returns_rate_limit_status_and_message(self):
        error = HTTPError(response=Mock(status_code=429))
        with patch(
            "project.main.SearchAnimeService.search_title_japanese",
            side_effect=error,
        ):
            with self.assertRaises(HTTPException) as raised:
                lookup_anime_external_japanese("ぼっち・ざ・ろっく！", "2022-10-08")

        self.assertEqual(raised.exception.status_code, 429)
        self.assertIn("稍後", raised.exception.detail)

    def test_lookup_returns_bad_gateway_for_other_upstream_errors(self):
        with patch(
            "project.main.SearchAnimeService.search_title_japanese",
            side_effect=RequestException("upstream unavailable"),
        ):
            with self.assertRaises(HTTPException) as raised:
                lookup_anime_external_japanese("ぼっち・ざ・ろっく！", "2022-10-08")

        self.assertEqual(raised.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()
