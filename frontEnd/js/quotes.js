/**
 * 動畫台詞統一在這裡維護。評分依分數選擇台詞，增加集數和看完全集則隨機抽選。
 * 按鈕、徽章、日期及清單狀態只用簡短直白的文字，避免台詞遮住操作意義。
 * 進度與失敗提示要寫明正在做什麼或哪個操作失敗，錯誤細節由呼叫端補上。
 */
export const quotes = {
  // 固定介面文字，請勿替換成動畫台詞。
  upcoming: "尚未上映",
  complete: "✓ 全集已看",
  undated: "播出未定",
  unread: "查看更新結果",
  leave: "離開",
  duplicate: "已加入清單",
  noMoreEpisodes: "這一季已經看完",
  duplicateLog: "這一集已有觀看紀錄",
  emptyLibrary: "目前沒有符合條件的收藏。",
  unwatched: "這一季還沒有觀看紀錄。",
  notFound: "找不到符合條件的動畫。",
  translating: "正在查詢中文片名…",
  searchingSequels: "正在搜尋續作…",
  deleteFailed: "刪除失敗",
  saving: "儲存中…",
  loading: "載入中…",
  searching: "搜尋中…",
  searchFailed: "搜尋失敗，請稍後再試。",
  saveFailed: "儲存失敗",

  // 操作完成後的提示可使用台詞。added 和 blacklist 由呼叫端加在結果摘要後。
  blacklist: "無法捨棄任何東西的人，就無法改變任何東西。",
  deleteLog: "任何人都會失去某些東西，但失去並不代表一切都結束了。",
  added: "吶，你知道嗎？櫻花飄落的速度是秒速五公分。",
  quit: "憧憬是距離理解最遙遠的感情。",
  finished: "這個世界是殘酷的，卻又如此美麗。",
  deleteShow: "活著的人，總是比離開的人更加寂寞。",
  saved: "我一直在尋找，我的容身之處。",
  deleteSeason: "我對妳的好感度已經降到負數了。",
  clearRating: "我的人生，不需要別人來打分數。",
};

export function ratingMessage(rate, title) {
  if (rate === -1) return quotes.clearRating;
  if (rate === 0) return "我的青春動漫物語好像搞錯了什麼";
  if (rate === 1) return "你是抱著多大的覺悟說出這種話的？";
  if (rate === 2) return "不是所有人都能成為自己想成為的人。";
  if (rate === 3) return `為什麼要演奏《${title}》！`;
  if (rate === 4) return "所謂的魔法，就是將想像化為現實的世界。";
  if (rate === 5) return "如果能夠重來，我依然會喜歡上你。";
  return quotes.saved;
}

export function incrementMessage() {
  const roll = Math.random();
  if (roll < .35) return "再...再一集就好...。";
  if (roll < .60) return "現在放棄的話，比賽就結束了。";
  if (roll < .80) return "你什麼時候產生了這集還沒結束的錯覺。";
  if (roll < .95) return "這一定都是命運石之門的選擇";
  return "真不愧是暗影大人";
}

export function finishMessage() {
  const roll = Math.random();
  if (roll < .50) return "如果能讓我再看一集，我什麼都願意做。";
  if (roll < .75) return "獻出心臟吧!";
  return "人的一生，就是不斷地與他人相遇和告別。";
}

// 以下彩蛋只回傳給右下角 notify。不要用於按鈕、表單、錯誤或載入提示。
// 同一次操作只顯示一條。批次補登跨過多個門檻時，取最高門檻。
function crossed(after, added, lines) {
  return lines.find(([n]) => after >= n && after - added < n)?.[1];
}

const memory = new Map();
function read(key) {
  try { return localStorage.getItem("myanime.quotes." + key) ?? memory.get(key); }
  catch { return memory.get(key); }
}
function write(key, value) {
  memory.set(key, value);
  try { localStorage.setItem("myanime.quotes." + key, value); } catch {}
}

export function collectionSnapshot(library) {
  const waiting = library.filter(show => show.seasons.some(s => s.status === "待看")).length;
  return { count: library.length, waiting };
}

export function collectionMessage(before, library) {
  const { count, waiting } = collectionSnapshot(library);
  return crossed(count, count - before.count, [
    [1000, "你所累積的，已經是一個世界了。"],
    [666, "契約成立。"],
    [404, "404 — 現實生活不存在。"],
    [100, "我已經變得更強了。"],
    [1, "歡迎來到這個世界。"],
  ]) || (before.waiting <= 100 && waiting > 100 && "你真的有打算看嗎？")
    || (before.waiting && !waiting && "不可能……這不可能！");
}

// 以作品為單位。資料庫沒有重看歷程，改用本機「已看完 → 觀看中」的次數。
export function statusMessage(show, previous, next, addedAt) {
  if (next === "棄番" && Date.now() - addedAt <= 10 * 60000) return "我們之間的緣分，真短啊。";
  if (next !== "觀看中") return;
  if (previous === "棄番") return "你終究還是回來了。";
  if (previous === "已看完") {
    const key = "rewatch." + show.animeId;
    const count = Number(read(key) || 0) + 1;
    write(key, String(count));
    if (count === 8) return "這是第 15532 次的夏天。";
  }
}

// 以裝置當地時間判斷，整點限定涵蓋該分鐘。相同時段一天只播一次。
function timeLine(now, title, finished) {
  const h = now.getHours(), m = now.getMinutes();
  if (h === 3 && !m) return `誰會想要在凌晨3點看${title}? 好耶! 3點了!`;
  if (!h && !m && finished) return "昨天的我，已經和這部作品一起結束了。";
  if (h === 23 && m === 59) return "今天的最後一集。真的。";
  if (h < 2) return "再一集就睡，這是我最後的波紋了。";
  if (h < 4) return "你以為現在是晚上，其實已經是明天了！";
  if (h < 6) return "早安，或者我該說晚安？";
  if (now.getDay() === 1 && h < 12) return "不想工作！好可怕！人類好可怕！";
  if (now.getDay() === 5 && h >= 18) return "自由だ！";
}

// 連看只計同一作品、間隔一小時內逐集新增的紀錄。整季補登只算入觀看統計。
let session;
export async function watchMessage({ show, previous, lastDate, finished, batch, added, todayAdded, cleared, now = new Date() }) {
  const day = now.toLocaleDateString("sv-SE");
  let run = 0;
  if (todayAdded && !batch) {
    run = session?.id === show.animeId && now - session.time < 3600000 ? session.run + 1 : 1;
    session = { id: show.animeId, time: now, run };
  }
  // 三點限定優先，避免剛好清空待看或達到里程碑時錯過。
  const atThree = now.getHours() === 3 && !now.getMinutes();
  const line = todayAdded && timeLine(now, show.title, finished);
  const key = "time." + (atThree ? "03:00" : line);
  if (atThree && line && read(key) !== day) {
    write(key, day);
    return line;
  }
  // 統計查詢失敗不能讓已成功的觀看操作顯示成失敗。
  let stats = {};
  try {
    const response = await fetch("/lookup/watch-summary?day=" + day, { signal: AbortSignal.timeout(2000) });
    if (response.ok) stats = await response.json();
  } catch {}
  const milestone = crossed(stats.total, added, [
    [10000, "你已經超越了人類的極限。"], [1000, "這一路走來，辛苦了。"],
  ]);
  if (milestone) return milestone;
  if (cleared) return "不可能……這不可能！";
  if (!todayAdded) return;
  const daily = crossed(stats.today, todayAdded, [
    [50, "你還是人類嗎？"], [24, "你的人生只剩下動畫了嗎？"], [12, "你剛剛是不是看完了一整季？"],
  ]);
  if (daily) return daily;
  if (stats.days === 7 && stats.today === todayAdded && read("streak") !== day) {
    write("streak", day);
    return "這就是我的忍道！";
  }
  if (previous === "棄番") return "你終究還是回來了。";
  const gap = (Date.parse(day) - Date.parse(lastDate)) / 86400000;
  if (gap >= 365) return "原來，我們還能再見面。";
  if (gap > 30) return "好久不見，你還記得我嗎？";
  if (run === 5) return "你已經停不下來了吧？";
  if (run === 3) return "再...再一集就好...";
  if (line && read(key) !== day) {
    write(key, day);
    return line;
  }
}
