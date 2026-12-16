import assert from "node:assert/strict";
import test from "node:test";
import { importTargetIds, releaseKey, uniqueSavedReleases } from "../frontEnd/js/saved-titles.js";

test("sequel imports use the originating card even if the preview omits it", () => {
  assert.deepEqual(importTargetIds("56", [{ id: "200927" }], () => 99), [56]);
});

test("search imports resolve all existing parents by AniList ID, including unchecked seasons", () => {
  const owners = new Map([["161645", 56], ["176301", 56], ["195516", 56]]);
  const seasons = [...owners.keys(), "200927"].map(id => ({ id }));
  const targets = () => importTargetIds(undefined, seasons, id => owners.get(id));
  assert.deepEqual(targets(), [56]);
  owners.set("195516", 98);
  assert.deepEqual(targets(), [56, 98]);
  owners.clear();
  assert.deepEqual(targets(), []);
});

test("local badge needs the same original title, year and quarter", () => {
  const saved = releaseKey("ぼっち・ざ・ろっく！", 2022, "FALL");
  const exact = releaseKey(" ぼっち・ざ・ろっく！ ", "2022", "FALL");
  const results = [
    exact,
    releaseKey("ぼっち・ざ・ろっく！", 2022, "SUMMER"),
    releaseKey("ぼっち・ざ・ろっく！", 2023, "FALL"),
    releaseKey("ぼっち・ざ・ろっく！ 2", 2022, "FALL"),
  ];
  assert.deepEqual([...uniqueSavedReleases([saved], results)], [exact]);
});

test("missing or ambiguous metadata cannot identify a saved work", () => {
  const key = releaseKey("同名", 2024, "WINTER");
  assert.equal(uniqueSavedReleases([key, key], [key]).size, 0);
  assert.equal(uniqueSavedReleases([key], [key, key]).size, 0);
  for (const missing of [
    releaseKey("", 2024, "WINTER"),
    releaseKey("同名", null, "WINTER"),
    releaseKey("同名", 2024, undefined),
  ]) {
    assert.equal(uniqueSavedReleases([missing], [missing]).size, 0);
  }
});
