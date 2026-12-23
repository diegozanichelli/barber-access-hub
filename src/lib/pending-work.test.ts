import { expect, test } from "bun:test";
import { pendingBadge, pendingTotal } from "./pending-work";

const none = { requests: 0, users: 0, withdrawals: 0, pix: 0 };

test("soma as quatro filas", () => {
  expect(pendingTotal({ requests: 1, users: 2, withdrawals: 14, pix: 308 })).toBe(325);
});

test("selo some em zero e limita números grandes", () => {
  expect(pendingBadge(none)).toBe(null);
  expect(pendingBadge({ ...none, pix: 99 })).toBe("99");
  expect(pendingBadge({ ...none, pix: 100 })).toBe("99+");
});

test("fila que falhou não apaga as outras", () => {
  expect(pendingBadge({ ...none, pix: null, users: 3 })).toBe("3");
});
