import { confirm, openEditor } from "./dialogs.js";
import {
  byId, cloneTemplate, dateToday, field, main, matchesTitle, meta, notify, options,
  progressText, quarters, save, select, setButtonIds, setCover, textInput,
} from "./ui.js";

const statuses = ["待看", "馬上看", "觀看中", "已看完", "棄番"];
const achievementTitles = ["陌生人", "動畫小手", "動畫好手", "動畫高手", "入門宅宅", "高級宅宅", "走火入魔", "尊榮宅宅", "至尊宅宅", "禁咒宅宅", "你宅斃了"];
export const catalog = [];
export let library = [];
export const filter = { title: "", year: "", quarter: "", total: "", rating: "", status: "全部" };
const expandedShows = new Set();
const expandedLogs = new Set();
const ratings = [0, 1, 2, 3, 4, 5];
export const tracked = season => ({ ...season, status: statuses[0], rating: "", logs: [] });
export const inLibrary = id => library.some(show => show.seasons.some(season => season.id === id));

function setLibraryArtwork(card, show) {
  const firstSeason = show.seasons[0];
  const summary = card.querySelector(".series-summary");
  const banner = summary.querySelector(".series-banner");
  if (show.banner_image) {
    banner.src = show.banner_image;
    banner.hidden = false;
  }
  setLibraryCover(summary, firstSeason, show.title);

  card.querySelectorAll("[data-season-id]").forEach(row => {
    const season = show.seasons.find(entry => entry.id === row.dataset.seasonId);
    setLibraryCover(row, season, `${show.title} ${season.title}`);
  });
}

function setLibraryCover(container, season, title) {
  setCover(container.querySelector("[data-cover]"), { cover: season?.cover_image ?? season?.cover }, title);
}

function seriesStats(seasons) {
  const movies = seasons.filter(season => ["劇場版", "MOVIE"].includes(season.type));
  const episodic = seasons.filter(season => !movies.includes(season));
  const tvSeasons = episodic.filter(season => season.type === "TV").length;
  const knownEpisodes = episodic.reduce((sum, season) => sum + (season.total ?? 0), 0);
  const unknownTotals = episodic.filter(season => season.total == null).length;
  const ratings = seasons.filter(season => String(season.rating ?? "").trim() !== "").map(season => Number(season.rating));
  const average = ratings.length ? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1) : "尚未評分";
  const episodeCount = unknownTotals ? `已知 ${knownEpisodes} 集，${unknownTotals} 個條目集數未定` : `共 ${knownEpisodes} 集`;
  return [`平均評分 ${average}`, `共 ${tvSeasons} 季`, episodeCount, `${movies.length} 部劇場版`];
}

export function libraryView() {
  const groups = library.map(show => {
    if (!matchesTitle(show, filter.title)) return "";
    const seasons = show.seasons.filter(season =>
      (filter.status === "全部" || season.status === filter.status) &&
      (!filter.year || String(season.year) === filter.year) &&
      (!filter.quarter || season.quarter === filter.quarter) &&
      (!filter.total || String(season.total) === filter.total) &&
      (!filter.rating || String(season.rating) === filter.rating));
    if (!seasons.length && (show.seasons.length || Object.entries(filter).some(([key, value]) => !["status", "title"].includes(key) && value) || filter.status !== "全部")) return "";
    const card = cloneTemplate("series-card");
    card.dataset.showId = show.id;
    card.open = expandedShows.has(show.id);
    card.querySelector("strong").textContent = show.title;
    card.querySelector('[lang="ja"]').textContent = show.japanese || "—";
    card.querySelector('[lang="en"]').textContent = show.english || "—";
    const stats = card.querySelector(".series-stats");
    seriesStats(show.seasons).forEach(stat => {
      const badge = document.createElement("span");
      badge.className = "chip";
      badge.textContent = stat;
      stats.append(badge);
    });
    const actions = card.querySelector(".group-actions");
    setButtonIds(actions, show.id);
    const rows = seasons.map(season => {
      const row = cloneTemplate("season-row");
      row.dataset.seasonId = season.id;
      const title = `${show.title} ${season.title}`;
      row.querySelector("h3").textContent = season.title;
      row.querySelector(".meta").innerHTML = `${progressText(season)} · ${meta(season)}`;
      const status = row.querySelector("select");
      status.dataset.seasonStatus = season.id;
      status.setAttribute("aria-label", `${title}觀看狀態`);
      status.innerHTML = options(statuses, season.status);
      row.querySelector("[data-season-rating]").innerHTML = options(ratings, season.rating, "尚未評分");
      row.querySelector('[data-action="finish"]').disabled = !season.total || season.logs.length >= season.total;
      renderSeasonProgress(row, season, title);
      renderSeasonLogs(row, season);
      return row;
    });
    actions.after(...rows);
    setLibraryArtwork(card, show);
    return card;
  }).filter(Boolean);
  const filters = byId("status-filters");
  if (!filters.hasChildNodes()) {
    ["全部", ...statuses].forEach(status => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = "status-filter";
      button.dataset.id = status;
      button.textContent = status;
      filters.append(button);
    });
  }
  filters.querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.id === filter.status);
  });
  const fields = byId("filter-form").elements;
  for (const name of ["title", "year", "total"]) fields[name].value = filter[name];
  fields.quarter.innerHTML = options(quarters, filter.quarter, "全部");
  fields.rating.innerHTML = options(ratings, filter.rating, "全部");
  byId("library-groups").replaceChildren(...groups);
  byId("library-empty").hidden = groups.length > 0;
}

function renderSeasonProgress(container, season, title) {
  const progress = container.querySelector("[data-season-progress]");
  const hasTotal = season.total > 0;
  progress.hidden = !hasTotal;
  progress.max = hasTotal ? season.total : 1;
  progress.value = season.logs.length;
  progress.setAttribute("aria-label", `${title}觀看進度`);

  const firstDate = season.logs.find(log => log.number === 1)?.date;
  const lastDate = hasTotal ? season.logs.find(log => log.number === season.total)?.date : null;
  for (const [selector, date] of [["[data-watch-start]", firstDate], ["[data-watch-end]", lastDate]]) {
    const time = container.querySelector(selector);
    time.textContent = date || "—";
    if (date) time.dateTime = date;
  }
}

function renderSeasonLogs(container, season) {
  const disclosure = container.querySelector("[data-season-logs]");
  disclosure.open = expandedLogs.has(season.id);
  disclosure.querySelector("[data-log-count]").textContent = `（${season.logs.length} 集）`;
  const rows = [...season.logs].sort((a, b) => a.number - b.number).map(log => {
    const row = cloneTemplate("log-row");
    row.cells[0].textContent = `第 ${log.number} 集`;
    row.cells[1].textContent = log.title || "—";
    row.cells[2].textContent = log.date;
    setButtonIds(row, log.number);
    return row;
  });
  disclosure.querySelector("tbody").replaceChildren(...rows);
  disclosure.querySelector("[data-log-table]").hidden = rows.length === 0;
  disclosure.querySelector("[data-log-empty]").hidden = rows.length > 0;
}

export function updateLibrarySummary() {
  main.querySelectorAll("details[data-show-id]").forEach(group => {
    if (group.open) expandedShows.add(group.dataset.showId);
    else expandedShows.delete(group.dataset.showId);
  });
  main.querySelectorAll("[data-season-logs]").forEach(disclosure => {
    const { seasonId } = disclosure.closest("[data-season-id]").dataset;
    if (disclosure.open) expandedLogs.add(seasonId);
    else expandedLogs.delete(seasonId);
  });
  const seasons = library.flatMap(show => show.seasons);
  const finished = seasons.filter(season => season.status === "已看完").length;
  const watched = seasons.reduce((count, season) => count + season.logs.length, 0);
  const rank = Math.min(Math.floor(finished / 10), achievementTitles.length - 1);
  document.querySelector("#achievement").textContent = finished >= 500 ? "轉生者" : achievementTitles[rank];
  document.querySelector("#achievement-seasons").textContent = `已看完 ${finished} 季`;
  document.querySelector("#achievement-episodes").textContent = `累計觀看 ${watched} 集`;
}

function saveProgress(season, message, render, removed = false) {
  if (season.total && season.logs.length >= season.total) season.status = "已看完";
  else if (removed && season.status === "已看完") season.status = "觀看中";
  else if (season.logs.length && ["待看", "馬上看"].includes(season.status)) season.status = "觀看中";
  save(message, render);
}

function nextEpisode(season) {
  const watched = new Set(season.logs.map(log => log.number));
  let number = 1;
  while (watched.has(number)) number += 1;
  return number;
}

function editShow(show, render) {
  openEditor("編輯作品",
    field("中文片名", textInput("title", show.title)) +
    field("日文片名", textInput("japanese", show.japanese)) +
    field("英文片名", textInput("english", show.english)), data => {
      const title = data.title.trim();
      if (!title) return "請輸入作品名稱。";
      const titles = { title, japanese: data.japanese.trim(), english: data.english.trim() };
      Object.assign(show, titles);
      save("已更新作品", render);
    });
}

function editSeason(season, render) {
  openEditor("編輯本季",
    field("季別或名稱", textInput("title", season.title, "例如第 2 季")) +
    field("作品類型", select("type", ["TV", "劇場版", "OVA", "特別篇"], season.type)) +
    field("播出年份", textInput("year", season.year, "", "number")) +
    field("播出季度", select("quarter", quarters, season.quarter, "未設定")) +
    field("總集數", textInput("total", season.total, "未知時留空", "number")), data => {
      if (!data.title.trim()) return "請輸入季別或名稱。";
      const total = data.total ? Number(data.total) : null;
      if (total != null && (total < 1 || total > 1000 || season.logs.some(log => log.number > total))) {
        return "總集數須介於 1 至 1000，且不能少於已記錄的最高集數。";
      }
      const values = { title: data.title.trim(), type: data.type, year: data.year || null, quarter: data.quarter, total };
      Object.assign(season, values);
      save("已更新本季", render);
    });
}

function editLog(season, log, render) {
  openEditor(log ? "編輯觀看紀錄" : "補登集數",
    field("集數", textInput("number", log?.number ?? nextEpisode(season), "", "number")) +
    field("單集標題", textInput("title", log?.title)) +
    field("觀看日期", textInput("date", log?.date ?? dateToday(), "", "date")), data => {
      const number = Number(data.number);
      if (!Number.isInteger(number) || number < 1 || (season.total != null && number > season.total)) return "請輸入有效集數。";
      if (season.logs.some(existing => existing !== log && existing.number === number)) return "這一集已經有觀看紀錄。";
      const values = { number, date: data.date || dateToday(), title: data.title.trim() };
      if (log) Object.assign(log, values);
      else season.logs.push(values);
      saveProgress(season, "已儲存觀看紀錄", render);
    });
}

export function handleLibraryAction(button, render, findSeasons) {
  const { action: kind, id } = button.dataset;
  const seasonId = button.closest("[data-season-id]")?.dataset.seasonId;
  const showId = button.closest("[data-show-id]")?.dataset.showId;
  const show = library.find(item => item.id === showId);
  const season = show?.seasons.find(item => item.id === seasonId);
  const targetShow = library.find(item => item.id === id);
  const log = season?.logs.find(item => item.number === Number(id));
  switch (kind) {
    case "status-filter": filter.status = id; render(); break;
    case "increment": {
      const number = nextEpisode(season);
      if (season.total != null && number > season.total) { notify("這一季已經看完"); break; }
      season.logs.push({ number, title: "", date: dateToday() });
      saveProgress(season, `已登記第 ${number} 集`, render);
      break;
    }
    case "finish":
      confirm("整季看完", "將以今天的日期補登剩餘集數，既有觀看紀錄會保留。", "標記為看完", () => {
        const watched = new Set(season.logs.map(entry => entry.number));
        const date = dateToday();
        for (let number = 1; number <= season.total; number += 1) {
          if (!watched.has(number)) season.logs.push({ number, title: "", date });
        }
        saveProgress(season, "已標記整季看完", render);
      }, false);
      break;
    case "edit-show": editShow(targetShow, render); break;
    case "find-seasons": findSeasons(targetShow); break;
    case "edit-season": editSeason(season, render); break;
    case "add-log": editLog(season, undefined, render); break;
    case "edit-log": editLog(season, log, render); break;
    case "delete-show": {
      const logs = targetShow.seasons.reduce((sum, entry) => sum + entry.logs.length, 0);
      const titles = targetShow.seasons.map(entry => entry.title).join("、");
      confirm(`刪除《${targetShow.title}》？`, `將刪除這部作品、${targetShow.seasons.length} 個季度或條目${titles ? `（${titles}）` : ""}及 ${logs} 筆觀看紀錄。`, "刪除作品", () => {
        library = library.filter(item => item !== targetShow);
        save("已刪除作品", render);
      });
      break;
    }
    case "delete-season":
      confirm(`刪除《${show.title}》${season.title}？`, `將一併刪除本季的 ${season.logs.length} 筆觀看紀錄。`, "刪除本季", () => {
        show.seasons = show.seasons.filter(item => item !== season);
        save("已刪除本季", render);
      });
      break;
    case "delete-log":
      confirm(`刪除第 ${log.number} 集紀錄？`, `將移除《${show.title}》${season.title}第 ${log.number} 集的觀看紀錄，並重新計算進度。`, "刪除紀錄", () => {
        season.logs = season.logs.filter(item => item !== log);
        saveProgress(season, "已刪除觀看紀錄", render, true);
      });
      break;
  }
}

export function handleLibraryChange(control, render) {
  const group = control.closest("[data-show-id]");
  const show = library.find(item => item.id === group.dataset.showId);
  const { seasonId } = control.closest("[data-season-id]").dataset;
  const season = show.seasons.find(item => item.id === seasonId);
  const isStatus = control.hasAttribute("data-season-status");
  season[isStatus ? "status" : "rating"] = control.value;
  save("已更新本季", render);
  const field = isStatus ? "data-season-status" : "data-season-rating";
  const updatedControl = main.querySelector(`[data-season-id="${CSS.escape(seasonId)}"] [${field}]`);
  const summary = main.querySelector(`[data-show-id="${CSS.escape(show.id)}"] summary`);
  (updatedControl || summary || main.querySelector('[data-action="status-filter"][aria-pressed="true"]'))?.focus();
}
