/**
 * Update center for missing season details and sequel recommendations.
 * Run scheduled or manual checks, display reports, and submit collection and blacklist choices.
 */

import { collectionMessage, collectionSnapshot, quotes } from "./quotes.js";
import { library } from "./library.js";
import { notify } from "./ui.js";

const reportColumns = [
  ["air_year", "上映年份"],
  ["air_season", "上映季度"],
  ["total_episodes", "總集數"],
];
const seasons = { winter: "冬季", spring: "春季", summer: "夏季", fall: "秋季" };

function renderUpdate({ id, anime_title, season_title, updates }) {
  const row = document.createElement("tr");
  const heading = document.createElement("strong");
  const title = anime_title?.trim();
  const season = (updates.season_title || season_title)?.trim();
  heading.textContent = title || season || `動畫 #${id}`;
  const name = row.insertCell();
  name.append(heading);
  if (title && season && season.replace(/[。.]+$/, "") !== title.replace(/[。.]+$/, "")) {
    const subtitle = document.createElement("span");
    subtitle.textContent = season;
    name.append(" ", subtitle);
  }
  name.title = name.textContent;
  for (const [key] of reportColumns) {
    const cell = row.insertCell();
    const value = updates[key];
    if (value == null || value === "") {
      cell.className = "unchanged";
      cell.textContent = "—";
    } else {
      cell.textContent = key === "air_season" ? seasons[value] ?? value : value;
    }
  }
  return row;
}

async function request(path, options) {
  const response = await fetch(path, { cache: "no-store", ...options });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

export function setupSeasonUpdates(reloadLibrary) {
  const byId = id => document.getElementById(id);
  const bell = byId("season-update");
  const dialog = byId("update-dialog");
  const leave = dialog.querySelector(".dialog-actions button");
  leave.textContent = quotes.leave;
  leave.setAttribute("aria-label", quotes.leave);
  const frequency = byId("update-frequency");
  const feedback = byId("update-feedback");
  const now = byId("update-now");
  const search = byId("sequel-now");
  const summary = byId("update-summary");
  const results = byId("update-results");
  // The submit bar can wrap on narrow screens or when the selection changes.
  const barObserver = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const height = target.getBoundingClientRect().height;
      if (height) target.parentElement.style.setProperty("--report-bar-height", height + "px");
    }
  });
  const reportStatus = byId("report-status");
  let reportVersion = 0;
  let savedFrequency = "";
  let checking = false;
  let unread = false;
  let infoDue = false;
  let sequelDue = false;


  function syncBell() {
    const due = infoDue || sequelDue;
    bell.querySelector(".spinner").hidden = !checking;
    bell.setAttribute("aria-busy", String(checking));
    bell.classList.toggle("unread", unread && !checking);
    bell.classList.toggle("due", due && !checking && !unread);
    bell.title = checking ? "正在檢查更新…" : unread ? quotes.unread
      : due ? "已到檢查日期" : "情報商人";
    bell.setAttribute("aria-label", unread && !checking ? `情報商人有未讀通知。${bell.title}` : bell.title);
  }

  function setBusy(busy) {
    frequency.disabled = busy;
    now.disabled = busy;
    search.disabled = busy;
  }

  async function loadSettings() {
    try {
      const settings = await request("/app_setting");
      savedFrequency = settings.frequency;
      byId("sequel-last").textContent = settings.last_new_check || "尚未檢查";
      frequency.value = savedFrequency;
      infoDue = settings.update_required;
      sequelDue = settings.sequel_required;
      const nextLabel = (required, next) => savedFrequency === "NEVER" ? "已停用" : required ? "已到期" : next;
      byId("update-last").textContent = settings.last_update_check || "尚未檢查";
      byId("update-next").textContent = nextLabel(infoDue, settings.next_update);
      byId("sequel-next").textContent = nextLabel(sequelDue, settings.next_sequel);
      syncBell();
      return true;
    } catch (error) {
      console.warn(error);
      byId("update-next").textContent = "—";
      byId("sequel-next").textContent = "—";
      feedback.textContent = "無法讀取最新設定，請重新整理頁面。";
      return false;
    }
  }

  function renderReport(report, day, time) {
    const card = document.createElement("article");
    const caption = document.createElement("h3");
    caption.textContent = `${day}　${time} · 補全資料 · ${report.content.length} 筆`;
    const table = document.createElement("table");
    table.setAttribute("aria-label", caption.textContent);
    const widths = document.createElement("colgroup");
    const values = document.createElement("col");
    values.span = reportColumns.length;
    widths.append(document.createElement("col"), values);
    table.append(widths);
    const head = table.createTHead();
    const barCell = head.insertRow().insertCell();
    barCell.colSpan = reportColumns.length + 1;
    const columns = head.insertRow();
    for (const label of ["動畫名稱", ...reportColumns.map(([, label]) => label)]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      columns.append(th);
    }
    table.createTBody().append(...report.content.map(renderUpdate));
    const acknowledge = document.createElement("button");
    acknowledge.type = "button";
    acknowledge.textContent = "我知道了";
    acknowledge.addEventListener("click", async () => {
      acknowledge.disabled = true;
      try {
        await request(`/update_report/${report.id}`, { method: "DELETE" });
        // Another tab may already have acknowledged this report.
        await loadReports();
      } catch (error) {
        console.warn(error);
        reportStatus.textContent = "無法確認已讀，請再試一次。";
      } finally {
        acknowledge.disabled = false;
      }
    });
    const bar = document.createElement("div");
    bar.className = "report-bar";
    bar.append(caption, acknowledge);
    barCell.append(bar);
    card.append(table);
    return card;
  }

  function renderSequels(report, day, time) {
    const card = document.createElement("article");
    card.dataset.report = report.id;
    card.className = "sequel-report";
    card.innerHTML = `
      <div class="report-bar">
        <h3></h3>
        <button type="button"></button>
      </div>
      `;
    card.querySelector("h3").textContent = `${day}　${time} · 打聽續作`;
    const submit = card.querySelector("button");
    const groups = new Map();
    const rows = report.content.map(item => {
      const season = item.season?.toLowerCase();
      const label = [item.seasonYear, seasons[season]].filter(Boolean).join(" · ") || quotes.undated;
      if (!groups.has(label)) {
        const section = document.createElement("section");
        section.innerHTML = `<div class="sequel-heading">
          <h4></h4><small></small><button type="button"></button>
        </div>`;
        section.querySelector("h4").textContent = label;
        const toggle = section.querySelector("button");
        const inputs = [];
        toggle.onclick = () => {
          const select = inputs.some(input => !input.disabled && !input.checked);
          for (const input of inputs) if (!input.disabled) input.checked = select;
          sync();
        };
        const order = (item.seasonYear || 9999) * 4 + Object.keys(seasons).indexOf(season);
        groups.set(label, { section, toggle, inputs, order });
      }
      const group = groups.get(label);
      const row = document.createElement("div");
      row.className = "sequel-row";
      row.innerHTML = `<input type="checkbox" checked>
        <div><a target="_blank" rel="noopener noreferrer"></a><small></small></div>
        <span class="sequel-format"></span>
        <button type="button" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">
            <g><circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/></g>
            <path d="M9 4 3 10l6 6M4 10h10a5 5 0 0 1 0 10h-4"/>
          </svg>
        </button>`;
      const add = row.querySelector("input");
      group.inputs.push(add);
      const block = row.querySelector("button");
      const names = [...new Set([item.title, item.title_jp, item.title_en]
        .map(name => name?.trim()).filter(Boolean))];
      const [title = "#" + item.id, alternate] = names;
      const link = row.querySelector("a");
      link.href = "https://anilist.co/anime/" + item.id;
      link.textContent = title;
      link.title = title;
      const subtitle = row.querySelector("small");
      const series = item.anime_title?.trim();
      subtitle.textContent = [...new Set([series, alternate])].filter(name => name && name !== title).join(" · ");
      subtitle.title = subtitle.textContent;
      row.querySelector(".sequel-format").textContent = item.format || "";
      add.setAttribute("aria-label", "收藏 " + title);
      block.title = "加入黑名單";
      block.setAttribute("aria-label", "黑名單 " + title);
      let previous = true;
      block.onclick = () => {
        if (!add.disabled) previous = add.checked;
        add.disabled = !add.disabled;
        add.checked = add.disabled ? false : previous;
        block.setAttribute("aria-pressed", String(add.disabled));
        block.title = add.disabled ? "復原" : "加入黑名單";
        sync();
      };
      add.onchange = sync;
      group.section.append(row);
      return { id: item.id, add };
    });
    for (const { section, inputs } of [...groups.values()].sort((a, b) => a.order - b.order)) {
      section.querySelector("small").textContent = `· ${inputs.length} 部`;
      card.append(section);
    }
    function sync() {
      for (const { toggle, inputs } of groups.values()) {
        const available = inputs.filter(input => !input.disabled);
        toggle.disabled = !available.length;
        toggle.textContent = available.length && available.every(input => input.checked) ? "取消本季" : "選取本季";
      }
      const count = rows.filter(r => r.add.checked).length;
      const blocked = rows.filter(r => r.add.disabled).length;
      submit.textContent = `送出 · 收藏 ${count}` + (blocked ? ` · 黑名單 ${blocked}` : "");
    }
    sync();
    submit.onclick = async () => {
      const selected = rows.filter(r => r.add.checked).map(r => r.id);
      const blacklist = rows.filter(r => r.add.disabled).map(r => r.id);
      card.inert = true;
      submit.disabled = true;
      try {
        const result = await request(`/update_report/${report.id}/apply`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ selected, blacklist }),
        });
        card.remove();
        feedback.textContent = `已收藏 ${result.added} 部，加入黑名單 ${result.blocked} 部。`;
        const before = collectionSnapshot(library);
        await loadReports();
        if (result.added) {
          try { await reloadLibrary(); }
          catch { feedback.textContent += " 請重新整理收藏庫。"; return; }
        }
        if (result.added || result.blocked) {
          notify(collectionMessage(before, library) || (result.blocked ? quotes.blacklist : quotes.added));
        }
      } catch (error) {
        console.warn(error);
        feedback.textContent = "無法確認送出結果，請重新開啟情報商人確認結果。";
        card.inert = false;
        submit.disabled = false;
      }
    };
    return card;
  }

  const infoTab = byId("info-tab");
  const sequelTab = byId("sequel-tab");
  let showingSequels = false;
  const messages = ["", ""];

  function showReports(sequels) {
    showingSequels = sequels;
    summary.textContent = messages[Number(sequels)];
    infoTab.setAttribute("aria-pressed", String(!sequels));
    sequelTab.setAttribute("aria-pressed", String(sequels));
    byId("info-settings").hidden = sequels;
    byId("sequel-settings").hidden = !sequels;
    let count = 0;
    for (const card of results.children) {
      card.hidden = card.classList.contains("sequel-report") !== sequels;
      if (!card.hidden) count++;
    }
    results.scrollTop = 0;
    reportStatus.textContent = count ? "" : "目前沒有未讀通知";
  }
  for (const tab of [infoTab, sequelTab]) {
    tab.onclick = () => {
      feedback.textContent = "";
      showReports(tab === sequelTab);
    };
  }

  async function loadReports() {
    const version = ++reportVersion;
    try {
      const reports = await request("/update_report");
      if (version !== reportVersion) return;
      const nodes = [];
      for (const report of reports) {
        // SQLite CURRENT_TIMESTAMP is UTC. Group by the viewer's local date.
        const stamp = new Date(report.created_at.replace(" ", "T") + "Z");
        const day = stamp.toLocaleDateString("zh-TW");
        const time = stamp.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false });
        if (report.type === "new") {
          // Keep pending choices when another report is processed.
          nodes.push(results.querySelector(`[data-report="${report.id}"]`) ?? renderSequels(report, day, time));
        } else {
          nodes.push(renderReport(report, day, time));
        }
      }
      barObserver.disconnect();
      results.replaceChildren(...nodes);
      results.querySelectorAll(".sequel-report .report-bar").forEach(bar => barObserver.observe(bar));
      unread = reports.length > 0;
      const total = reports.filter(r => r.type === "new").length;
      infoTab.textContent = "補全資料" + (reports.length > total ? ` (${reports.length - total})` : "");
      sequelTab.textContent = "打聽續作" + (total ? ` (${total})` : "");
      showReports(showingSequels);
      syncBell();
    } catch (error) {
      if (version !== reportVersion) return;
      console.warn(error);
      reportStatus.textContent = "無法取得最新通知，請重新開啟情報商人。";
    }
  }

  if (!("closedBy" in dialog)) {
    const outside = event => {
      const rect = dialog.getBoundingClientRect();
      return event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom);
    };
    let startedOutside = false;
    dialog.addEventListener("pointerdown", event => { startedOutside = outside(event); });
    dialog.addEventListener("click", event => {
      if (startedOutside && outside(event)) dialog.close();
      startedOutside = false;
    });
  }

  bell.addEventListener("click", () => {
    dialog.showModal();
    loadReports();
  });

  frequency.addEventListener("change", async () => {
    setBusy(true);
    feedback.textContent = "儲存中…";
    const value = frequency.value;
    try {
      const saved = await request("/app_setting", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frequency: value }),
      });
      if (saved !== true) throw new Error("Setting was not saved");
      savedFrequency = value;
      feedback.textContent = "已儲存更新頻率。";
      if (await loadSettings() && (infoDue || sequelDue)) {
        feedback.textContent = "已儲存。下次開啟時會自動檢查到期的項目。";
      }
    } catch (error) {
      console.warn(error);
      frequency.value = savedFrequency;
      feedback.textContent = "頻率儲存失敗，請再試一次。";
    } finally {
      setBusy(false);
    }
  });

  async function check(sequels) {
    setBusy(true);
    checking = true;
    syncBell();
    feedback.textContent = "";
    const status = text => {
      messages[Number(sequels)] = text;
      if (showingSequels === sequels) summary.textContent = text;
    };
    status(sequels ? quotes.searchingSequels : "正在比對 AniList 資料，可關閉視窗繼續使用。");
    try {
      const path = sequels ? "/update_new_season" : "/update_missing_season_info";
      const rows = await request(path, { method: "POST" });
      if (sequels) status(rows.length ? "" : "沒有找到新續作。");
      else status(rows.length ? `已補齊 ${rows.length} 筆動畫資料。` : "檢查完成，目前沒有可補齊的資料。");
      if (rows.length) unread = true;
      await Promise.all([loadSettings(), loadReports()]);
      if (!sequels && rows.length) {
        try {
          await reloadLibrary();
        } catch {
          status("資料已補齊，請重新整理清單。");
        }
      }
    } catch (error) {
      console.warn(error);
      status(sequels ? "續作搜尋失敗，請稍後再試。" : "資料更新失敗，請稍後再試。");
    } finally {
      checking = false;
      syncBell();
      setBusy(false);
    }
  }

  now.addEventListener("click", () => check(false));
  search.addEventListener("click", () => check(true));

  async function startup() {
    if (await loadSettings()) {
      if (infoDue) await check(false);
      if (sequelDue) await check(true);
    }
    setBusy(false);
  }

  loadReports();
  // Recheck the due date after any other tab finishes its startup check.
  if (navigator.locks) return navigator.locks.request("myanime-startup-check", startup);
  return startup();
}
