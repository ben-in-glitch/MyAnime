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
  const frequency = byId("update-frequency");
  const feedback = byId("update-feedback");
  const now = byId("update-now");
  const summary = byId("update-summary");
  const results = byId("update-results");
  const reportStatus = byId("report-status");
  let reportVersion = 0;
  let savedFrequency = "";
  let checking = false;
  let unread = false;
  let due = false;

  function syncBell() {
    bell.querySelector(".spinner").hidden = !checking;
    bell.setAttribute("aria-busy", String(checking));
    bell.classList.toggle("unread", unread);
    bell.classList.toggle("due", due && !checking);
    bell.title = checking ? "更新中心：檢查中…" : unread ? "查看更新結果"
      : due ? "更新中心：已到檢查日期" : "更新中心";
    bell.setAttribute("aria-label", bell.title);
  }

  function setBusy(busy) {
    frequency.disabled = busy;
    now.disabled = busy;
  }

  async function loadSettings() {
    try {
      const settings = await request("/app_setting");
      savedFrequency = settings.frequency;
      frequency.value = savedFrequency;
      due = settings.update_required;
      byId("update-last").textContent = settings.last_update_check || "尚未檢查";
      byId("update-next").textContent = savedFrequency === "NEVER" ? "已停用"
        : due ? "已到期" : settings.next_update;
      syncBell();
      return true;
    } catch (error) {
      console.warn(error);
      byId("update-next").textContent = "—";
      feedback.textContent = "無法讀取最新設定，請重新整理頁面。";
      return false;
    }
  }

  function renderReport(report, day, time) {
    const card = document.createElement("article");
    const caption = document.createElement("h3");
    caption.textContent = `${day}　${time} · 補齊 ${report.content.length} 筆動畫資料`;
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
        nodes.push(renderReport(report, day, time));
      }
      results.replaceChildren(...nodes);
      unread = reports.length > 0;
      reportStatus.textContent = unread ? `未讀通知（${reports.length}）` : "目前沒有未讀通知";
      syncBell();
    } catch (error) {
      if (version !== reportVersion) return;
      console.warn(error);
      reportStatus.textContent = "無法取得最新通知，請重新開啟更新中心。";
    }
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
      if (await loadSettings() && due) {
        feedback.textContent = "已儲存。下次開啟時會自動檢查，也可以立即檢查。";
      }
    } catch (error) {
      console.warn(error);
      frequency.value = savedFrequency;
      feedback.textContent = "頻率儲存失敗，請重試。";
    } finally {
      setBusy(false);
    }
  });

  async function check() {
    setBusy(true);
    checking = true;
    syncBell();
    feedback.textContent = "";
    summary.textContent = "正在比對 AniList 資料，可關閉視窗繼續使用。";
    try {
      const rows = await request("/update_missing_season_info", { method: "POST" });
      summary.textContent = rows.length ? `已補齊 ${rows.length} 筆動畫資料`
        : "檢查完成，目前沒有可補齊的資料。";
      if (rows.length) unread = true;
      due = false;
      await Promise.all([loadSettings(), loadReports()]);
      if (rows.length) {
        try {
          await reloadLibrary();
        } catch {
          summary.textContent += "。清單載入失敗，請重新整理頁面。";
        }
      }
    } catch (error) {
      console.warn(error);
      summary.textContent = "無法完成更新，請稍後再試。";
    } finally {
      checking = false;
      syncBell();
      setBusy(false);
    }
  }

  now.addEventListener("click", () => {
    if (!now.disabled) check();
  });

  async function startup() {
    const loaded = await loadSettings();
    if (loaded && due && savedFrequency !== "NEVER") return check();
    setBusy(false);
  }

  loadReports();
  // Recheck the due date after any other tab finishes its startup check.
  if (navigator.locks) return navigator.locks.request("myanime-startup-check", startup);
  return startup();
}
