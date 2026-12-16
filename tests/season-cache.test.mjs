import assert from "node:assert/strict";
import test from "node:test";

test("returning to a seasonal page reuses its results and pending titles", async t => {
  const element = {
    addEventListener() {},
    querySelectorAll: () => [],
    focus() {},
    scrollIntoView() {},
  };
  globalThis.window = element;
  globalThis.document = {
    ...element,
    querySelector: () => element,
    getElementById: () => element,
  };
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    delete globalThis.document;
    delete globalThis.window;
  });

  const requests = [];
  let finishTitles;
  const titles = new Promise(resolve => { finishTitles = resolve; });
  globalThis.fetch = async url => {
    requests.push(url);
    if (url.includes("anime_chinese_titles")) return { ok: true, json: () => titles };
    const params = new URL(url, "http://localhost").searchParams;
    const id = Number(params.get("page"));
    return { ok: true, json: async () => ({ media: [{ id, title: {} }], hasNextPage: id === 1 }) };
  };

  const { search, getSeasonalAnime, changeSeasonPage } = await import("../frontEnd/js/search.js");
  search.mode = "search_season";
  const view = [() => {}, () => true];
  await getSeasonalAnime("2025", "", ...view);
  await changeSeasonPage(2, ...view);
  const before = requests.length;
  await changeSeasonPage(1, ...view);
  assert.equal(requests.length, before);
  finishTitles({ 1: "中文片名" });
  await getSeasonalAnime("2025", "春", ...view);
  assert.ok(requests.some(url => url.includes("season=SPRING&page=1")));
});
