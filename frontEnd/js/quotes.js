/**
 * Anime-themed feedback for library and search actions.
 * Keep fixed lines and weighted viewing messages together for easy editing.
 */

export const quotes = {
  blacklist: "無法捨棄任何東西的人，就無法改變任何東西。",
  deleteLog: "任何人都會失去某些東西，但失去並不代表一切都結束了。",
  deleteFailed: "然而我拒絕。",
  added: "吶，你知道嗎？櫻花飄落的速度是秒速五公分。",
  duplicate: "已經加入過了，你是從a線來的嗎?",
  quit: "憧憬是距離理解最遙遠的感情。",
  finished: "這個世界是殘酷的，卻又如此美麗。",
  notFound: "即使忘記了你的名字，我也不會忘記喜歡你的心情。",
  searching: "搜尋中 - 比起做不到而後悔，我寧願做了再後悔。",
  searchFailed: "搜尋失敗 - 我不當人啦 jojo",
  noMoreEpisodes: "奇蹟不是免費的。",
  upcoming: "未上映 Explosion!",
  duplicateLog: "不想工作！好可怕！人類好可怕！",
  searchingSequels: "你下一句要說的是……",
  deleteShow: "活著的人，總是比離開的人更加寂寞。",
  saved: "我一直在尋找，我的容身之處。",
  emptyLibrary: "如果不曾期待，就不會感到失望。",
  loading: "載入中 - 妳的夢想，就是我的夢想。",
  translating: "翻譯中 - 妳明明什麼都不懂。",
  saving: "儲存中 - 我對普通的人類沒有興趣。",
  saveFailed: "儲存失敗 - 我希望你能幸福，即使那份幸福裡沒有我。",
  unwatched: "人不是為了工作而活著，而是為了活著而工作。",
  deleteSeason: "我對妳的好感度已經降到負數了。",
  clearRating: "我的人生，不需要別人來打分數。",
  complete: "你說什麼! 看完了。",
  undated: "今天的風兒甚是喧囂啊。",
  unread: "這就是命運石之門的選擇。",
  leave: "離開",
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
