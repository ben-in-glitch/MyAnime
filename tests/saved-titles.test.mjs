import assert from "node:assert/strict";
import test from "node:test";
import { releaseKey, uniqueSavedReleases } from "../frontEnd/js/saved-titles.js";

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
