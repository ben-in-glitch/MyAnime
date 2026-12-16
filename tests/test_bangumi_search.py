import unittest
from unittest.mock import Mock, patch

from project.bangumi_request import bangumi_search_anime


def response_with(results):
    response = Mock()
    response.json.return_value = {"data": results}
    return response


class BangumiSearchTests(unittest.TestCase):
    def test_simplified_match_skips_original_query(self):
        anime = {"id": 328609, "name_cn": "孤独摇滚！"}
        with patch(
            "project.bangumi_request.requests.post",
            return_value=response_with([anime]),
        ) as post:
            results = bangumi_search_anime("孤獨", include_related=True)

        post.assert_called_once()
        self.assertEqual(post.call_args.kwargs["json"]["keyword"], "孤独")
        self.assertEqual(results[0]["name_cn"], "孤獨搖滾！")

    def test_unchanged_query_is_not_retried_when_empty(self):
        with patch(
            "project.bangumi_request.requests.post",
            return_value=response_with([]),
        ) as post:
            self.assertEqual(bangumi_search_anime("孤独"), [])

        post.assert_called_once()

    def test_empty_simplified_search_retries_original_query(self):
        bocchi = {
            "id": 328609,
            "name": "ぼっち・ざ・ろっく！",
            "name_cn": "孤独摇滚！",
        }
        with patch(
            "project.bangumi_request.requests.post",
            side_effect=[response_with([]), response_with([bocchi])],
        ) as post:
            results = bangumi_search_anime("孤獨", include_related=True)

        self.assertEqual(post.call_count, 2)
        self.assertEqual(post.call_args_list[0].kwargs["json"]["keyword"], "孤独")
        self.assertEqual(post.call_args_list[1].kwargs["json"]["keyword"], "孤獨")
        self.assertEqual([anime["id"] for anime in results], [328609])
        self.assertEqual(results[0]["name_cn"], "孤獨搖滾！")

    def test_japanese_title_with_kana_keeps_original_query(self):
        with patch(
            "project.bangumi_request.requests.post",
            return_value=response_with([]),
        ) as post:
            bangumi_search_anime("ぼっち・ざ・ろっく！", include_related=True)

        post.assert_called_once()
        self.assertEqual(
            post.call_args.kwargs["json"]["keyword"],
            "ぼっち・ざ・ろっく！",
        )


if __name__ == "__main__":
    unittest.main()
