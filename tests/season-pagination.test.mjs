import assert from "node:assert/strict";
import test from "node:test";
import { findLastPage, pageNumbers } from "../frontEnd/js/season-pagination.js";

test("finds the last page even when the probe goes past it", async () => {
  for (let last = 2; last <= 128; last++) {
    const visited = new Set();
    const total = await findLastPage(async page => {
      assert.ok(!visited.has(page));
      visited.add(page);
      return { media: page <= last ? [{ id: page }] : [], hasNextPage: page < last };
    });
    assert.equal(total, last);
    assert.ok(visited.size <= 2 * Math.ceil(Math.log2(last)));
  }
});

test("does not interpret a failed probe as the last page", async () => {
  await assert.rejects(findLastPage(async () => { throw new Error("429"); }), /429/);
  await assert.rejects(findLastPage(async () => ({})));
});

test("keeps the first, current and last pages accessible", () => {
  assert.deepEqual(pageNumbers(1, 2), [1, 2]);
  assert.deepEqual(pageNumbers(3, 18), [1, 2, 3, 4, 5, null, 18]);
  assert.deepEqual(pageNumbers(9, 18), [1, null, 7, 8, 9, 10, 11, null, 18]);
  assert.deepEqual(pageNumbers(18, 18), [1, null, 14, 15, 16, 17, 18]);
});
