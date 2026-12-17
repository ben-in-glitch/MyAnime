const labels = {
  season_title: "中文名稱",
  air_year: "上映年份",
  air_season: "上映季度",
  total_episodes: "總集數",
};
const seasons = { winter: "冬季", spring: "春季", summer: "夏季", fall: "秋季" };

function renderUpdate({ id, anime_title, season_title, updates }) {
  const item = document.createElement("li");
  const heading = document.createElement("h3");
  const title = anime_title?.trim();
  const season = season_title?.trim();
  heading.textContent = title || season || `動畫 #${id}`;
  item.append(heading);
  if (title && season && season !== title) {
    const subtitle = document.createElement("p");
    subtitle.textContent = season;
    item.append(subtitle);
  }
  for (const [key, value] of Object.entries(updates)) {
    const line = document.createElement("p");
    const next = document.createElement("b");
    next.textContent = key === "air_season" ? seasons[value] ?? value : value;
    line.append(`${labels[key] ?? key}　未填 → `, next);
    item.append(line);
  }
  return item;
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

  bell.addEventListener("click", () => {
    unread = false;
    syncBell();
    dialog.showModal();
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
    results.hidden = true;
    summary.textContent = "正在比對 AniList 資料，可關閉視窗繼續使用。";
    try {
      const rows = await request("/update_missing_season_info", { method: "POST" });
      results.replaceChildren(...rows.map(renderUpdate));
      results.hidden = false;
      results.scrollTop = 0;
      summary.textContent = rows.length ? `已補齊 ${rows.length} 筆動畫資料`
        : "檢查完成，目前沒有可補齊的資料。";
      unread = rows.length > 0 && !dialog.open;
      due = false;
      await loadSettings();
      if (rows.length) {
        try {
          await reloadLibrary();
        } catch {
          summary.textContent += "。清單載入失敗，請重新整理頁面。";
        }
      }
    } catch (error) {
      console.warn(error);
      unread = !dialog.open;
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
    summary.textContent = "可隨時檢查並補齊收藏中的年份、季度與集數。";
    setBusy(false);
  }

  // Recheck the due date after any other tab finishes its startup check.
  if (navigator.locks) return navigator.locks.request("myanime-startup-check", startup);
  return startup();
}
