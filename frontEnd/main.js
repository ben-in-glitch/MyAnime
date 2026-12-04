const statuses = ["待看", "馬上看", "觀看中", "已看完", "棄番"];
const achievementTitles = ["陌生人", "動畫小手", "動畫好手", "動畫高手", "入門宅宅", "高級宅宅", "走火入魔", "尊榮宅宅", "至尊宅宅", "禁咒宅宅", "你宅斃了"];
let catalog = [];
let library = [];
const dateToday = () => new Date().toLocaleDateString("sv-SE");
const tracked = season => ({ ...season, status: statuses[0], rating: "", logs: [] });
const main = document.querySelector("#main");
const confirmDialog = document.querySelector("#confirm");
const editDialog = document.querySelector("#edit");
const editForm = document.querySelector("#edit-form");
const toast = document.querySelector("#toast");
const defaultQuarter = () => ["冬", "春", "夏", "秋"][Math.floor(new Date().getMonth() / 3)];
const search = { title: "", year: "", quarter: "", mode: "全部", seriesId: "" };
const filter = { title: "", year: "", quarter: "", total: "", rating: "", status: "全部" };
const expandedShows = new Set();
const expandedLogs = new Set();
let page = "library";
let pendingConfirmation;
let pendingEdit;
let toastTimer;

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
const options = (values, current, emptyLabel) =>
  (emptyLabel ? `<option value="">${emptyLabel}</option>` : "") +
  values.map(value => `<option${String(value) === String(current) ? " selected" : ""}>${escapeHtml(value)}</option>`).join("");
const field = (label, markup) => `<label>${label}${markup}</label>`;
const textInput = (name, value, placeholder = "", type = "text") =>
  `<input name="${name}" type="${type}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}"${type === "number" ? ' min="0"' : ""}>`;
const select = (name, values, current, emptyLabel) =>
  `<select name="${name}">${options(values, current, emptyLabel)}</select>`;
const placeholder = title => `<div class="cover placeholder">${escapeHtml(title)}</div>`;
const cover = (season, title) => season?.cover
  ? `<img class="cover" src="${escapeHtml(season.cover)}" alt="${escapeHtml(title)}封面" data-cover-title="${escapeHtml(title)}" loading="lazy">`
  : placeholder(title);
const meta = season => [season.year && `${season.year} ${season.quarter || ""}`, season.type, season.total == null ? "集數未定" : `${season.total} 集`]
  .filter(Boolean).map(escapeHtml).join(" · ");
const progressText = season => season.total == null ? `已看 ${season.logs.length} 集` : `${season.logs.length} / ${season.total} 集`;
const inLibrary = id => library.some(show => show.seasons.some(season => season.id === id));
const matchesTitle = (show, query) => [show.title, show.japanese, show.english].some(name => (name || "").toLowerCase().includes(query.trim().toLowerCase()));

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3600);
}

function save(message, refresh = render) {
  refresh();
  notify(message);
}

function navigate(next) {
  page = next;
  render();
  window.scrollTo(0, 0);
  main.querySelector(`[data-view="${page}"] h1`)?.focus({ preventScroll: true });
}

const byId = id => document.getElementById(id);
const cloneTemplate = id => byId(id).content.firstElementChild.cloneNode(true);
const quarters = ["春", "夏", "秋", "冬"];
const ratings = [0, 1, 2, 3, 4, 5];

function setCover(root, season, title) {
  root.innerHTML = cover(season, title);
}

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

function setSearchArtwork(card) {
  const form = card.querySelector("[data-import-form]");
  const show = catalog.find(entry => entry.id === form.dataset.showId);
  const season = show.seasons.find(entry => entry.id === card.dataset.resultId);
  setSearchCover(card.querySelector("summary"), season, show.title);
  if (!card.open) return;
  form.querySelectorAll('input[name="season"]').forEach(checkbox => {
    const entry = show.seasons.find(item => item.id === checkbox.value);
    setSearchCover(checkbox.closest("label"), entry, `${show.title} ${entry.title}`);
  });
  card.dataset.previewArtworkLoaded = "true";
}

function setSearchCover(container, season, title) {
  const image = season.coverImage;
  setCover(container.querySelector("[data-cover]"), {
    cover: image?.medium ?? image?.large ?? image?.extraLarge ?? season.cover,
  }, title);
}

function setButtonIds(root, id) {
  root.querySelectorAll("button[data-action]").forEach(button => { button.dataset.id = id; });
}

function explore() {
  const year = search.mode === "當季新番" ? new Date().getFullYear() : search.year;
  const quarter = search.mode === "當季新番" ? defaultQuarter() : search.quarter;
  const form = byId("search-form");
  form.elements.title.value = search.title;
  form.elements.year.value = year;
  form.elements.quarter.innerHTML = options(quarters, quarter, "全部季度");
  main.querySelectorAll('[data-action="search-mode"]').forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.id === search.mode);
  });

  const matchingShows = catalog.filter(show => search.seriesId
    ? show.id === search.seriesId
    : matchesTitle(show, search.title));
  const results = matchingShows.flatMap(show => show.seasons
    .filter(season => (!year || String(season.year) === String(year)) && (!quarter || season.quarter === quarter))
    .map(season => {
      const card = cloneTemplate("search-card");
      card.dataset.resultId = season.id;
      card.querySelector("strong").textContent = `${show.title} · ${season.title}`;
      card.querySelector(".meta").innerHTML = meta(season);
      populateImport(card, show);
      setSearchArtwork(card);
      refreshImport(card);
      return card;
    }));
  byId("search-results").replaceChildren(...results);
  byId("search-count").textContent = `${results.length} 個項目`;
  byId("search-empty").hidden = results.length > 0;
}

function findSeasons(show) {
  const source = catalog.find(entry => entry.id === show.id);
  Object.assign(search, {
    title: source?.title ?? show.title, year: "", quarter: "", mode: "全部", seriesId: source?.id ?? "",
  });
  navigate("explore");
  const results = [...byId("search-results").children];
  const card = results.find(result => !inLibrary(result.dataset.resultId)) ?? results[0];
  if (card) {
    card.open = true;
    card.querySelector("summary").focus();
  }
}

function populateImport(card, show) {
  const form = card.querySelector("[data-import-form]");
  form.dataset.showId = show.id;
  const rows = show.seasons.map(season => {
    const row = cloneTemplate("import-row");
    const checkbox = row.querySelector("input");
    checkbox.value = season.id;
    checkbox.checked = true;
    checkbox.setAttribute("aria-label", season.title);
    setCover(row.querySelector("[data-cover]"), null, `${show.title} ${season.title}`);
    row.querySelector("strong").textContent = season.title;
    row.querySelector(".meta").innerHTML = meta(season);
    return row;
  });
  form.querySelector("[data-import-seasons]").replaceChildren(...rows);
}

function updateImportButton(form) {
  const count = new FormData(form).getAll("season").length;
  const button = form.querySelector("[data-import-button]");
  button.textContent = count ? `加入 ${count} 個項目` : "加入清單";
  button.disabled = count === 0;
}

function refreshImport(card) {
  const resultId = card.dataset.resultId;
  card.querySelector("[data-saved-badge]").hidden = !inLibrary(resultId);
  const form = card.querySelector("[data-import-form]");
  form.querySelectorAll('input[name="season"]').forEach(checkbox => {
    const saved = inLibrary(checkbox.value);
    checkbox.disabled = saved;
    if (saved) checkbox.checked = false;
    const badge = checkbox.closest("label").querySelector(".chip");
    badge.textContent = saved ? "已收藏" : "目前選擇";
    badge.hidden = !saved && checkbox.value !== resultId;
  });
  updateImportButton(form);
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

function libraryView() {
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

function render() {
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
  document.querySelectorAll("nav button").forEach(button => {
    const current = page === "explore" ? "explore" : "library";
    if (button.dataset.page === current) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  main.querySelectorAll("[data-view]").forEach(view => {
    view.hidden = view.dataset.view !== page;
  });
  const renderView = { explore, library: libraryView }[page];
  renderView();
}

main.addEventListener("error", event => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains("series-banner")) {
    event.target.hidden = true;
  } else if (event.target instanceof HTMLImageElement && event.target.dataset.coverTitle) {
    event.target.outerHTML = placeholder(event.target.dataset.coverTitle);
  }
}, true);

function confirm(title, description, label, callback, destructive = true) {
  document.querySelector("#confirm-title").textContent = title;
  document.querySelector("#confirm-copy").textContent = description;
  const button = document.querySelector("#confirm-action");
  button.textContent = label;
  button.className = destructive ? "danger" : "primary";
  pendingConfirmation = callback;
  confirmDialog.returnValue = "cancel";
  confirmDialog.showModal();
  confirmDialog.querySelector('[value="cancel"]').focus();
}

confirmDialog.addEventListener("close", () => {
  const callback = pendingConfirmation;
  pendingConfirmation = null;
  if (confirmDialog.returnValue === "confirm") callback?.();
});

function openEditor(title, fields, callback) {
  document.querySelector("#edit-title").textContent = title;
  byId("edit-fields").innerHTML = fields;
  editForm.querySelector('[role="alert"]').hidden = true;
  pendingEdit = callback;
  editDialog.showModal();
}

editForm.addEventListener("submit", event => {
  event.preventDefault();
  const result = pendingEdit(Object.fromEntries(new FormData(editForm)));
  if (result) {
    const error = editForm.querySelector('[role="alert"]');
    error.textContent = result;
    error.hidden = false;
    return;
  }
  editDialog.close();
});
editForm.addEventListener("click", event => {
  if (event.target.matches("[data-close-editor]")) editDialog.close();
});

function saveProgress(season, message, removed = false) {
  if (season.total && season.logs.length >= season.total) season.status = "已看完";
  else if (removed && season.status === "已看完") season.status = "觀看中";
  else if (season.logs.length && ["待看", "馬上看"].includes(season.status)) season.status = "觀看中";
  save(message);
}

function nextEpisode(season) {
  const watched = new Set(season.logs.map(log => log.number));
  let number = 1;
  while (watched.has(number)) number += 1;
  return number;
}

function editShow(show) {
  openEditor("編輯作品",
    field("中文片名", textInput("title", show.title)) +
    field("日文片名", textInput("japanese", show.japanese)) +
    field("英文片名", textInput("english", show.english)), data => {
      const title = data.title.trim();
      if (!title) return "請輸入作品名稱。";
      const titles = { title, japanese: data.japanese.trim(), english: data.english.trim() };
      Object.assign(show, titles);
      save("已更新作品");
    });
}

function editSeason(season) {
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
      save("已更新本季");
    });
}

function editLog(season, log) {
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
      saveProgress(season, "已儲存觀看紀錄");
    });
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.page) navigate(button.dataset.page);
  const { action: kind, id } = button.dataset;
  if (!kind) return;
  const seasonId = button.closest("[data-season-id]")?.dataset.seasonId;
  const showId = button.closest("[data-show-id]")?.dataset.showId;
  const show = library.find(item => item.id === showId);
  const season = show?.seasons.find(item => item.id === seasonId);
  const targetShow = library.find(item => item.id === id);
  const log = season?.logs.find(item => item.number === Number(id));
  switch (kind) {
    case "search-mode":
      Object.assign(search, { mode: id, year: "", quarter: "", seriesId: "" });
      render();
      break;
    case "status-filter": filter.status = id; render(); break;
    case "close-preview": {
      const card = button.closest("details");
      card.open = false;
      card.querySelector("summary").focus();
      break;
    }
    case "increment": {
      const number = nextEpisode(season);
      if (season.total != null && number > season.total) { notify("這一季已經看完"); break; }
      season.logs.push({ number, title: "", date: dateToday() });
      saveProgress(season, `已登記第 ${number} 集`);
      break;
    }
    case "finish":
      confirm("整季看完", "將以今天的日期補登剩餘集數，既有觀看紀錄會保留。", "標記為看完", () => {
        const watched = new Set(season.logs.map(entry => entry.number));
        const date = dateToday();
        for (let number = 1; number <= season.total; number += 1) {
          if (!watched.has(number)) season.logs.push({ number, title: "", date });
        }
        saveProgress(season, "已標記整季看完");
      }, false);
      break;
    case "edit-show": editShow(targetShow); break;
    case "find-seasons": findSeasons(targetShow); break;
    case "edit-season": editSeason(season); break;
    case "add-log": editLog(season); break;
    case "edit-log": editLog(season, log); break;
    case "delete-show": {
      const logs = targetShow.seasons.reduce((sum, entry) => sum + entry.logs.length, 0);
      const titles = targetShow.seasons.map(entry => entry.title).join("、");
      confirm(`刪除《${targetShow.title}》？`, `將刪除這部作品、${targetShow.seasons.length} 個季度或條目${titles ? `（${titles}）` : ""}及 ${logs} 筆觀看紀錄。`, "刪除作品", () => {
        library = library.filter(item => item !== targetShow);
        save("已刪除作品");
      });
      break;
    }
    case "delete-season":
      confirm(`刪除《${show.title}》${season.title}？`, `將一併刪除本季的 ${season.logs.length} 筆觀看紀錄。`, "刪除本季", () => {
        show.seasons = show.seasons.filter(item => item !== season);
        save("已刪除本季");
      });
      break;
    case "delete-log":
      confirm(`刪除第 ${log.number} 集紀錄？`, `將移除《${show.title}》${season.title}第 ${log.number} 集的觀看紀錄，並重新計算進度。`, "刪除紀錄", () => {
        season.logs = season.logs.filter(item => item !== log);
        saveProgress(season, "已刪除觀看紀錄", true);
      });
      break;
  }
});

main.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(event.target);
  if (event.target.id === "search-form") {
    Object.assign(search, Object.fromEntries(data), { mode: "全部", seriesId: "" });
    render();
  } else if (event.target.id === "filter-form") {
    Object.assign(filter, Object.fromEntries(data));
    render();
  } else if (event.target.matches("[data-import-form]")) {
    const source = catalog.find(item => item.id === event.target.dataset.showId);
    const chosen = new Set(data.getAll("season"));
    const seasons = source.seasons.filter(season => chosen.has(season.id) && !inLibrary(season.id));
    if (!seasons.length) return;
    const existing = library.find(item => item.id === source.id);
    if (existing) existing.seasons.push(...seasons.map(season => tracked(season)));
    else library.push({ ...source, seasons: seasons.map(season => tracked(season)) });
    Object.assign(filter, { title: "", year: "", quarter: "", total: "", rating: "", status: "全部" });
    save(`已加入待看清單，共 ${seasons.length} 個項目`, () => {
      byId("search-results").querySelectorAll("[data-result-id]").forEach(refreshImport);
    });
    event.target.closest("details").querySelector("summary").focus();
  }
});

main.addEventListener("change", event => {
  const control = event.target;
  if (control.matches("[data-season-status], [data-season-rating]")) {
    const group = control.closest("[data-show-id]");
    const show = library.find(item => item.id === group.dataset.showId);
    const { seasonId } = control.closest("[data-season-id]").dataset;
    const season = show.seasons.find(item => item.id === seasonId);
    const isStatus = control.hasAttribute("data-season-status");
    season[isStatus ? "status" : "rating"] = control.value;
    save("已更新本季");
    const field = isStatus ? "data-season-status" : "data-season-rating";
    const updatedControl = main.querySelector(`[data-season-id="${CSS.escape(seasonId)}"] [${field}]`);
    const summary = main.querySelector(`[data-show-id="${CSS.escape(show.id)}"] summary`);
    (updatedControl || summary || main.querySelector('[data-action="status-filter"][aria-pressed="true"]'))?.focus();
    return;
  }
  if (event.target.form?.matches("[data-import-form]")) {
    updateImportButton(event.target.form);
  }
});

byId("search-results").addEventListener("toggle", event => {
  const card = event.target;
  if (card.matches("[data-result-id]") && card.open && !card.dataset.previewArtworkLoaded) {
    setSearchArtwork(card);
  }
}, true);

render();
