import unittest

from fastapi import HTTPException

from project.validation import season_fields, validate_input


LONG_ANIME_TITLE = (
    "追放されたチート付与魔術師は気ままなセカンドライフを謳歌する。　"
    "～俺は武器だけじゃなく、あらゆるものに『強化ポイント』を付与できるし、"
    "俺の意思でいつでも効果を解除できるけど、残った人たち大丈夫？～"
)


class SeasonTitleValidationTests(unittest.TestCase):
    def test_accepts_long_anime_title(self):
        fields = season_fields(
            {
                "type": "TV",
                "season_title": LONG_ANIME_TITLE,
                "season_title_jp": LONG_ANIME_TITLE,
            },
            creating=True,
        )

        self.assertEqual(fields["season_title"], LONG_ANIME_TITLE)

    def test_rejects_unreasonably_long_season_title(self):
        with self.assertRaises(HTTPException):
            validate_input(season_title="x" * 501)


if __name__ == "__main__":
    unittest.main()
