import json
import os
import sqlite3
from contextlib import contextmanager, nullcontext
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING or __package__:
    from .model import (
        NULLABLE_SEASON_FIELDS,
        Anime,
        AnimeUpdate,
        AppSettingUpdate,
        EpisodeFilters,
        EpisodeLog,
        EpisodeLogUpdate,
        SeasonFilters,
        SeasonStatus,
        SeasonStatusUpdate,
        SeasonWithAnimeTitle,
        UpdateReport,
    )
else:
    from model import (
        NULLABLE_SEASON_FIELDS,
        Anime,
        AnimeUpdate,
        AppSettingUpdate,
        EpisodeFilters,
        EpisodeLog,
        EpisodeLogUpdate,
        SeasonFilters,
        SeasonStatus,
        SeasonStatusUpdate,
        SeasonWithAnimeTitle,
        UpdateReport,
    )


#2026-01-05


#-------- Database schema ---------------------------------------------
anime = '''CREATE TABLE IF NOT EXISTS anime (
                id INTEGER PRIMARY KEY,
                title TEXT NOT NULL UNIQUE,
                title_jp TEXT,
                title_en TEXT
)'''

season_status = '''CREATE TABLE IF NOT EXISTS season_status (
                id INTEGER PRIMARY KEY,
                anime_id INTEGER NOT NULL,
                anilist_id INTEGER UNIQUE,
                type TEXT,
                status TEXT NOT NULL
                    CHECK(status IN ('plan','watching','finished','next','quit')),
                season_title TEXT,
                season_title_jp TEXT,
                season_title_en TEXT,
                total_episodes INTEGER,
                air_year INTEGER,
                air_season TEXT CHECK (air_season IN ('','winter','spring','summer','fall')) DEFAULT '',
                rate INTEGER CHECK(rate between -1 and 5) DEFAULT -1,
                cover_image TEXT,
                FOREIGN KEY (anime_id)
                    REFERENCES anime(id)
                    ON DELETE CASCADE
)'''

episode_log = '''CREATE TABLE IF NOT EXISTS episode_log (
                id INTEGER PRIMARY KEY,
                season_status_id INTEGER NOT NULL,
                episode INTEGER NOT NULL,
                episode_title TEXT NOT NULL,
                watch_date DATE DEFAULT CURRENT_DATE,

                UNIQUE (season_status_id, episode),
                FOREIGN KEY (season_status_id) 
                    REFERENCES season_status(id)
                    ON DELETE CASCADE
)'''

app_setting = '''CREATE TABLE IF NOT EXISTS app_setting (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                last_update_check DATE DEFAULT NULL,
                last_new_check DATE DEFAULT NULL,
                frequency TEXT NOT NULL DEFAULT 'QUARTERLY' CHECK (frequency IN ('NEVER','MONTHLY','QUARTERLY','YEARLY'))
)'''

update_report = '''CREATE TABLE IF NOT EXISTS update_report(
                    id INTEGER PRIMARY KEY,
                    type TEXT NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    content TEXT NOT NULL
)'''

sequel_blacklist = '''CREATE TABLE IF NOT EXISTS sequel_blacklist(
                      anilist_id INTEGER PRIMARY KEY UNIQUE NOT NULL,
                      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
)'''

working_tables = [anime,season_status,episode_log,app_setting,update_report,sequel_blacklist]


#-------- Database access ---------------------------------------------
class AnimeDB:
    #-------- Database connections and initialization ---------------------
    def __init__(self):
        self.db_path = Path(__file__).resolve().parents[1] / "myanime.db"

    @contextmanager
    def get_connection(self, *, immediate=False):
        conn = sqlite3.connect(self.db_path)
        try:
            if immediate:
                conn.execute("BEGIN IMMEDIATE")
            yield conn
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()

    def init_db(self):
        is_new = not self.db_path.exists()

        with self.get_connection(immediate=True) as conn:
            for table in working_tables:
                conn.execute(table)
            conn.execute("INSERT OR IGNORE INTO app_setting (id) VALUES (1)")
            conn.execute(update_report)
        return is_new

    def remove_db(self):
        if os.path.exists(self.db_path):
            os.remove(self.db_path)
            return True
        return False

    #-------- Shared record updates ---------------------------------------
    def _update(self, table, data: AnimeUpdate | SeasonStatusUpdate | EpisodeLogUpdate, *, connection=None):
        values = data.model_dump(mode="json", exclude={"id"}, exclude_none=True)
        if isinstance(data, SeasonStatusUpdate):
            for field in data.model_fields_set.intersection(NULLABLE_SEASON_FIELDS):
                values.setdefault(field, None)
        if not values:
            return False
        assignments = ", ".join(f"{column} = ?" for column in values)
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return conn.execute(
                f"UPDATE {table} SET {assignments} WHERE id = ?", (*values.values(), data.id)
            ).rowcount > 0

    #-------- Anime series ------------------------------------------------
    def anime_get_or_create(self, data: Anime, *, connection=None):
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            row = conn.execute(
                "INSERT INTO anime (title, title_jp, title_en) VALUES (?, ?, ?) "
                "ON CONFLICT(title) DO NOTHING RETURNING id",
                (data.title, data.title_jp, data.title_en),
            ).fetchone()
            if row:
                return True, row[0]
            return False, conn.execute("SELECT id FROM anime WHERE title = ?", (data.title,)).fetchone()[0]

    def anime_update(self, data: AnimeUpdate, *, connection=None):
        return self._update("anime", data, connection=connection)

    def anime_delete(self, pk):
        select = "SELECT anime.title FROM anime WHERE id = ?"
        delete = "DELETE FROM anime WHERE id = ?"
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            row = cur.execute(select,(pk,)).fetchone()
            if row:
                res = cur.execute(delete, (pk,))
                return res.rowcount > 0, row[0]
            else:
                return False, row

    def lookup_anime(self,title=""):
        select = ("SELECT a.id AS id, "
                  "a.title AS anime_title, "
                  "a.title_jp AS anime_title_jp, " \
                  "a.title_en AS anime_title_en, "
                  "first_season.cover_image AS main_image, "
                  "ss.season_count AS season_count, "
                  "ss.total_eps AS total_eps, "
                  "ss.avg_rate AS avg_rate, "
                  "MIN(e.watch_date) AS first_watch_date, "
                  "MAX(e.watch_date) AS last_watch_date "
                  "FROM anime a "
                  "LEFT JOIN (SELECT anime_id, MIN(id) AS first_season_id, COUNT(*) AS season_count, "
                  "SUM(total_episodes) AS total_eps, ROUND(AVG(NULLIF(rate, -1)),2) AS avg_rate "
                  "FROM season_status "
                  "GROUP BY anime_id) ss ON ss.anime_id = a.id "
                  "LEFT JOIN season_status first_season ON first_season.id = ss.first_season_id "
                  "LEFT JOIN season_status s ON a.id = s.anime_id "
                  "LEFT JOIN episode_log e ON s.id = e.season_status_id "
                  "WHERE a.title like ? "
                  "GROUP BY a.id")
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select,("%" + title + "%", ))
            return fetch_all_as_dict(cur)

    def get_series_titles(self):
        with self.get_connection() as conn:
            return dict(conn.execute("SELECT id, title FROM anime"))

    #-------- Season records and watch status -----------------------------
    def season_status_get_or_create(self, data: SeasonStatus, *, connection=None):
        insert = (
            "INSERT INTO season_status "
            "(anime_id, anilist_id, type, status, season_title, season_title_jp, season_title_en, "
            "total_episodes, air_year, air_season, rate, cover_image) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(anilist_id) DO UPDATE "
            "SET cover_image = COALESCE(excluded.cover_image, season_status.cover_image), "
            "season_title_jp = COALESCE(season_status.season_title_jp, excluded.season_title_jp), "
            "season_title_en = COALESCE(season_status.season_title_en, excluded.season_title_en) "
            "WHERE season_status.anime_id = excluded.anime_id RETURNING id"
        )
        params = (
            data.anime_id, data.anilist_id, data.type, data.status, data.season_title,
            data.season_title_jp, data.season_title_en,
            data.total_episodes, data.air_year, data.air_season, data.rate, data.cover_image,
        )
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            row = conn.execute(insert, params).fetchone()
            return (True, row[0]) if row else (False, None)

    def season_status_update(self, data: SeasonStatusUpdate, *, connection=None):
        return self._update("season_status", data, connection=connection)

    def season_status_delete(self, pk):
        select = ("SELECT a.title AS anime_title, s.type AS season "
                  "FROM season_status s "
                  "LEFT JOIN anime a ON s.anime_id = a.id "
                  "WHERE s.id = ?")
        delete = "DELETE FROM season_status WHERE id = ?"
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            row = cur.execute(select,(pk,)).fetchone()
            if row:
                res = cur.execute(delete, (pk,))
                return res.rowcount > 0, row

            return False, row

    def update_status(self,season_status_id):
        select = ("SELECT s.total_episodes, s.status, COUNT(e.id) "
                  "FROM season_status s LEFT JOIN episode_log e "
                  "ON e.season_status_id = s.id AND e.episode BETWEEN 1 AND s.total_episodes "
                  "WHERE s.id = ? GROUP BY s.id")
        with self.get_connection(immediate=True) as conn:
            row = conn.execute(select, (season_status_id,)).fetchone()
            if row is None:
                return False
            total, current, watched = row
            status = "finished" if total and watched >= total else "watching"
            if status == current:
                return False
            conn.execute("UPDATE season_status SET status = ? WHERE id = ?", (status, season_status_id))
            return True

    def lookup_season_status(self, filters: SeasonFilters | None = None):
        filters = filters or SeasonFilters()
        values = filters.model_dump(exclude_none=True)
        fields = [f"s.{column} = ?" for column in values]
        params = tuple(values.values())
        select = (f"SELECT a.id AS id, "
                  f"s.id AS season_status_id, "
                  f"s.anilist_id AS anilist_id, "
                  f"s.cover_image AS cover_image, "
                  f"a.title AS anime_title, "
                  f"a.title_jp AS anime_title_jp, "
                  f"a.title_en AS anime_title_en, "
                  f"s.type AS season, "
                  f"s.season_title AS season_title, "
                  f"s.season_title_jp AS season_title_jp, "
                  f"s.season_title_en AS season_title_en, "
                  f"s.total_episodes AS total_episodes, "
                  f"MAX(e.episode) AS cur_episode, "
                  f"COUNT(e.id) AS watched_count, "
                  f"COUNT(CASE WHEN e.episode BETWEEN 1 AND s.total_episodes THEN 1 END) AS watched_in_range, "
                  f"s.status AS status, "
                  f"s.air_year AS air_year, "
                  f"s.air_season AS air_season, "
                  f"s.rate AS rate, "
                  f"MIN(e.watch_date) AS first_watch_date, "
                  f"MAX(e.watch_date) AS last_watch_date "
                  f"FROM anime a "
                  f"LEFT JOIN season_status s ON a.id = s.anime_id "
                  f"LEFT JOIN episode_log e ON s.id = e.season_status_id ")
        if fields:
            select += " WHERE " + " AND ".join(fields)
        if filters.status == "finished":
            select += " GROUP BY a.id, s.id ORDER BY MAX(e.watch_date) DESC"
        else:
            select += " GROUP BY a.id, s.id ORDER BY s.air_year DESC, CASE s.air_season WHEN 'winter' THEN 1 WHEN 'spring' THEN 2 WHEN 'summer' THEN 3 WHEN 'fall' THEN 4 ELSE 99 END, s.id"

        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select, params)
            res = fetch_all_as_dict(cur)
            return res if res else None

    def lookup_season_resolve(self,season_id):
        select = ("SELECT "
                  "type AS season, "
                  "status, "
                  "season_title, "
                  "season_title_jp, "
                  "season_title_en, "
                  "air_year, "
                  "air_season, "
                  "rate, "
                  "total_episodes "
                  "FROM season_status WHERE id = ?")

        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select, (season_id,))
            res = fetch_all_as_dict(cur)
            return res if res else None

    #-------- Episode logs and watch dates --------------------------------
    def watch_summary(self, day):
        # Use the viewer's local calendar day, independent of server timezone.
        with self.get_connection() as conn:
            total, today, days = conn.execute("""
                SELECT COUNT(*), COUNT(CASE WHEN watch_date = :day THEN 1 END),
                       COUNT(DISTINCT CASE WHEN watch_date BETWEEN date(:day, '-6 days')
                                             AND :day THEN watch_date END)
                FROM episode_log
            """, {"day": day.isoformat()}).fetchone()
        return {"total": total, "today": today, "days": days}

    def episode_log_get_or_create(self, data: EpisodeLog):
        insert = (
            "INSERT INTO episode_log (season_status_id, episode, episode_title, watch_date) VALUES (?, ?, ?, ?) "
            "ON CONFLICT(season_status_id, episode) DO NOTHING RETURNING id"
        )
        with self.get_connection() as conn:
            row = conn.execute(
                insert, (data.season_status_id, data.episode, data.episode_title, data.watch_date.isoformat() if data.watch_date is not None else None),
            ).fetchone()
            if row:
                return True, row[0]
            return False, conn.execute(
                "SELECT id FROM episode_log WHERE season_status_id = ? AND episode = ?",
                (data.season_status_id, data.episode),
            ).fetchone()[0]

    def episode_log_update(self, data: EpisodeLogUpdate):
        return self._update("episode_log", data)

    def episode_log_delete(self,pk):
        select = ("SELECT "
                  "a.title AS title, "
                  "s.type AS season, "
                  "e.episode AS episode, "
                  "e.episode_title AS episode_title "
                  "FROM episode_log e "
                  "LEFT JOIN season_status s "
                  "ON s.id = e.season_status_id "
                  "LEFT JOIN anime a "
                  "ON a.id = s.anime_id "
                  "WHERE e.id = ?")
        delete = "DELETE FROM episode_log WHERE id = ?"
        with self.get_connection() as conn:
            cur = conn.cursor()
            row = cur.execute(select, (pk,)).fetchone()
            if row:
                res = cur.execute(delete,(pk,))
                return res.rowcount > 0, row
            return False, row

    def lookup_episode_log(self, filters: EpisodeFilters | None = None):
        values = (filters or EpisodeFilters()).model_dump(mode="json", exclude_none=True)
        fields = [f"e.{column} = ?" for column in values]
        params = tuple(values.values())
        select = ("SELECT "
                  "s.type AS season, "
                  "e.id AS episode_id, "
                  "e.episode AS episode, "
                  "e.episode_title AS episode_title, "
                  "e.watch_date AS watch_date "
                  "FROM anime a "
                  "LEFT JOIN season_status s ON a.id = s.anime_id "
                  "LEFT JOIN episode_log e ON s.id = e.season_status_id")

        if fields:
            select += " WHERE " + " AND ".join(fields)
            select += " ORDER BY a.id, s.type, e.episode ASC"

        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select,params)
            res = fetch_all_as_dict(cur)
            return res if res else None

    #-------- AniList IDs and sequel candidates ---------------------------
    def get_all_anilist_id(self,*,connection=None):
        select = "SELECT anilist_id, anime_id FROM season_status"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            cur = conn.cursor()
            res = cur.execute(select).fetchall()
            return {anilist_id:anime_id for anilist_id,anime_id in res}

    def get_all_anilist_id_candidate(self,*,connection=None):
        select = "SELECT anilist_id, anime_id FROM season_status WHERE status IS NOT 'quit'"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            cur = conn.cursor()
            res = cur.execute(select).fetchall()
            return {anilist_id: anime_id for anilist_id, anime_id in res}

    #-------- Missing season details --------------------------------------
    def lookup_missing_season_info(self,*,connection=None):
        select = ("SELECT s.*, a.title AS anime_title "
                  "FROM season_status s LEFT JOIN anime a ON a.id = s.anime_id "
                  "WHERE ("
                  "air_year IS NULL "
                  "OR air_season IS '' "
                  "OR air_season IS NULL "
                  "OR total_episodes IS NULL) "
                  "AND anilist_id IS NOT NULL")

        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            cur = conn.cursor()
            cur.execute(select)
            res = fetch_all_as_dict(cur)

        return [SeasonWithAnimeTitle.model_validate(r) for r in res]

    #-------- Update settings and schedules -------------------------------
    def get_app_setting(self):
        select = "SELECT * FROM app_setting"
        t_day = date.today()
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(select)
            res = fetch_all_as_dict(cur)[0]

        interval = {"MONTHLY": 1, "QUARTERLY": 3, "YEARLY": 12}.get(res["frequency"])

        def schedule(last_check):
            if not interval:
                return False, None
            if not last_check:
                return True, t_day
            start_month = (t_day.month - 1) // interval * interval
            period_start = date(t_day.year, start_month + 1, 1)
            year_offset, month = divmod(start_month + interval, 12)
            next_check = date(t_day.year + year_offset, month + 1, 1)
            return date.fromisoformat(last_check) < period_start, next_check

        res["update_required"], res["next_update"] = schedule(res["last_update_check"])
        res["sequel_required"], res["next_sequel"] = schedule(res["last_new_check"])
        return res

    def update_app_setting_frequency(self,freq:AppSettingUpdate):
        freq_option = ["NEVER","MONTHLY","QUARTERLY","YEARLY"]
        if freq.frequency not in freq_option:
            return False
        update = f"UPDATE app_setting SET frequency = ? WHERE id = 1"
        with self.get_connection() as conn:
            cur = conn.cursor()
            cur.execute(update,(freq.frequency,))
            res = cur.rowcount > 0
        return res

    def update_app_setting_check(self,col, *, connection=None) -> bool:
        update = f"UPDATE app_setting SET {col} = ? WHERE id = 1"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return conn.execute(update,(date.today().isoformat(),)).rowcount > 0

    #-------- Update reports ----------------------------------------------
    def get_update_report(self, report_id: int | None = None, *, connection=None) -> list[dict] | dict | None:
        if report_id is None:
            select = "SELECT * FROM update_report ORDER BY created_at DESC, id DESC"
            params = ()
        else:
            select = "SELECT * FROM update_report WHERE id = ?"
            params = (report_id,)
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            res = fetch_all_as_dict(conn.execute(select, params))

        for row in res:
            row["content"] = json.loads(row["content"])

        if report_id is not None:
            return res[0] if res else None
        return res

    def insert_update_report(self, data: UpdateReport, *, connection=None):
        insert = "INSERT INTO update_report (type, content) VALUES (?,?)"

        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return conn.execute(insert, (data.type,json.dumps(data.content, ensure_ascii=False))).lastrowid

    def delete_update_report(self, data_id: int, *, connection=None) -> bool:
        delete = "DELETE FROM update_report WHERE id = ?"

        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return conn.execute(delete,(data_id,)).rowcount > 0

    #-------- Sequel blacklist --------------------------------------------
    def get_sequel_blacklist(self,*,connection=None):
        select = "SELECT anilist_id FROM sequel_blacklist"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return [row[0] for row in conn.execute(select)]

    def insert_sequel_blacklist(self,anilist_id,*,connection=None):
        insert = "INSERT INTO sequel_blacklist (anilist_id) VALUES (?) " \
                "ON CONFLICT (anilist_id) DO NOTHING"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
                    return conn.execute(insert, (anilist_id,)).lastrowid

    #-------- Unused by the current frontend ----------------------------
    # Kept for the standalone blacklist endpoint and legacy import service.
    def remove_sequel_blacklist(self,anilist_id,*,connection=None):
        delete = "DELETE FROM sequel_blacklist WHERE anilist_id = ?"
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            return conn.execute(delete, (anilist_id,)).rowcount > 0

    def is_anilist_id_existing(self, anilist_id: int, *, connection=None):
        select = ("SELECT id, anime_id, anilist_id "
                "FROM season_status "
                "WHERE anilist_id = ?")
        with (nullcontext(connection) if connection is not None else self.get_connection()) as conn:
            cur = conn.cursor()
            cur.execute(select,(anilist_id,))
            return fetch_all_as_dict(cur)


#-------- Query result conversion -------------------------------------
def fetch_all_as_dict(cur):
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


#-------- Manual database check ---------------------------------------
if __name__ == "__main__":
    db = AnimeDB()
    res = db.get_all_anilist_id_candidate()
    print(next(iter(res.items()), None))
