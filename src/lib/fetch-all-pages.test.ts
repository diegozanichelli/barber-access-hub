import { expect, test } from "bun:test";
import { fetchAllPages } from "./fetch-all-pages";

test("junta todas as páginas, inclusive quando a última vem cheia", async () => {
  for (const total of [0, 3, 4, 5]) {
    const all = Array.from({ length: total }, (_, i) => i);
    const rows = await fetchAllPages(
      async (from, to) => ({ data: all.slice(from, to + 1), error: null }),
      2,
    );
    expect(rows).toEqual(all);
  }
});
