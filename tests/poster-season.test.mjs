import assert from "node:assert/strict";
import test from "node:test";
import { isComplete, nextEpisode, representativeSeason } from "../frontEnd/js/poster-season.js";

test("the first planned season stays active until finished despite a newer sort key", () => {
  const first = { id: "1", status: "待看", logs: [], total: 2 };
  const second = { id: "2", status: "待看", logs: [], total: 2 };
  const seasons = [first, second];
  const initial = { sortKey: second, statuses: new Map(seasons.map(s => [s.id, s.status])) };
  assert.equal(representativeSeason([second, first], seasons, initial), first);
  first.status = "觀看中";
  first.logs.push({ number: 1 });
  assert.equal(representativeSeason([second], seasons, initial), first);
  assert.equal(nextEpisode(first), 2);
  first.logs.push({ number: 2 });
  assert.equal(representativeSeason([second], seasons, initial), second);
  second.status = "已看完";
  assert.ok(isComplete(representativeSeason([], seasons, initial)));
});

test("watching takes priority over next and planned within the active filter", () => {
  const seasons = ["待看", "馬上看", "觀看中"].map((status, id) => ({ status, id }));
  assert.equal(representativeSeason(seasons, seasons), seasons[2]);
  assert.equal(representativeSeason(seasons.slice(0, 2), seasons), seasons[1]);
  assert.equal(representativeSeason([seasons[0]], seasons), seasons[0]);
});

test("quick add handles gaps and completed seasons without guessing an episode", () => {
  assert.equal(nextEpisode({ watchedCount: 3, highestEpisode: 3 }), 4);
  assert.equal(nextEpisode({ watchedCount: 2, highestEpisode: 3 }), null);
  assert.equal(nextEpisode({ logs: [{ number: 1 }, { number: 3 }] }), 2);
  assert.ok(isComplete({ total: 12, watchedInRange: 12 }));
  assert.ok(isComplete({ status: "已看完", total: null }));
});
