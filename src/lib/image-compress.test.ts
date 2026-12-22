import { describe, expect, test } from "bun:test";
import { fitWithin } from "./image-compress";

describe("fitWithin", () => {
  test("reduz foto grande de celular mantendo a proporção", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  test("não amplia foto que já é pequena", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});
