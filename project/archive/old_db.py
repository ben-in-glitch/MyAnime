"""Queries used only by the archived API."""

from ..db import AnimeDB, fetch_all_as_dict
from ..model import WatchStatus
from .old_model import AnimeResolveQuery, EpisodeCountQuery


class LegacyAnimeDB(AnimeDB):
    #-------- Series and episode resolution -------------------------------
    def lookup_anime_resolve(self, query: AnimeResolveQuery):
        select = ("SELECT a.id AS anime_id, "
                  "a.title AS anime_title, "
                  "a.title_jp AS anime_title_jp, "
                  "s.id AS season_id, "
                  "s.season_title AS season_title, "
                  "e.id AS episode_id, "
                  "e.episode AS episode "
                  "FROM anime a "
                  "LEFT JOIN season_status s ON a.id = s.anime_id "
                  "LEFT JOIN episode_log e ON s.id = e.season_status_id "
                  "WHERE a.title = ?")

        field, param = [], [query.title]
        if query.type:
            field.append("s.type = ?")
            param.append(query.type)
        if query.episode:
            field.append("e.episode = ?")
            param.append(query.episode)
        if field:
            select += " AND " + " AND ".join(field)
        select += " GROUP BY a.id"
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select, param)
            res = fetch_all_as_dict(cur)
            return res if res else None

    def lookup_episode_resolve(self,episode_id):
        select = ("SELECT episode, episode_title, watch_date "
                  "FROM episode_log "
                  "WHERE id = ?")

        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select, (episode_id,))
            res = fetch_all_as_dict(cur)
            return res if res else None

    #-------- Library statistics ------------------------------------------
    def count_status(self, status: WatchStatus):
        select = "SELECT COUNT(*) FROM season_status WHERE status = ?"
        with self.get_connection() as conn:
            cur = conn.cursor()
            res = cur.execute(select, (status,)).fetchone()
        return res[0]

    def count_watched_episode(self, query: EpisodeCountQuery | None = None):
        query = query or EpisodeCountQuery()
        select = ("SELECT "
                  "COUNT(*) AS watched_episodes "
                  "FROM episode_log e "
                  "JOIN season_status s ON s.id = e.season_status_id ")
        field, params = [], []
        if query.anime_id:
            field.append("anime_id = ?")
            params.append(query.anime_id)
        if query.season_status_id:
            field.append("season_status_id = ?")
            params.append(query.season_status_id)
        if field:
            select += " WHERE " + " AND ".join(field)
        with self.get_connection() as conn:
            cur = conn.cursor()
            res =cur.execute(select,params).fetchall()
            return sum(i[0] for i in res)

    def count_total_episodes(self, query: EpisodeCountQuery):
        select = "SELECT total_episodes FROM season_status WHERE anime_id = ?"
        params = [query.anime_id]
        if query.season_status_id:
            select += " AND id = ?"
            params.append(query.season_status_id)
        with self.get_connection() as conn:
            cur = conn.cursor()
            count = cur.execute(select, params).fetchall()
        return sum(row[0] or 0 for row in count)
