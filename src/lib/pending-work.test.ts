import { expect, test } from "bun:test";
import { diagnosesToReview, pendingBadge, pendingTotal } from "./pending-work";

const none = { movements: 0, diagnoses: 0, requests: 0, users: 0, withdrawals: 0, pix: 0 };

test("soma todas as filas", () => {
  expect(
    pendingTotal({ diagnoses: 3, movements: 2, requests: 1, users: 2, withdrawals: 14, pix: 308 }),
  ).toBe(330);
});

test("selo some em zero e limita números grandes", () => {
  expect(pendingBadge(none)).toBe(null);
  expect(pendingBadge({ ...none, pix: 99 })).toBe("99");
  expect(pendingBadge({ ...none, pix: 100 })).toBe("99+");
});

test("fila que falhou não apaga as outras", () => {
  expect(pendingBadge({ ...none, pix: null, users: 3 })).toBe("3");
});

const diagnosis = (shiftId: string, risk: string, amount: number | null, id = shiftId) => ({
  id,
  shiftId,
  report: { risk },
  facts: {
    difference:
      amount === null ? null : { stage: "fechamento" as const, amount, kind: "falta" as const },
  },
});

test("diagnósticos: maior risco primeiro, um item por turno, sai ao confirmar a causa", () => {
  const reports = [
    diagnosis("a", "baixo", 5, "a2"),
    diagnosis("b", "alto", 950),
    diagnosis("a", "alto", 5, "a1"),
    diagnosis("c", "alto", 80),
  ];
  const queue = diagnosesToReview(reports, ["c"]);
  expect(queue.map((group) => group.map((item) => item.id))).toEqual([["b"], ["a2", "a1"]]);
});

test("diagnósticos: centavos e turnos sem diferença não entram na fila", () => {
  const reports = [diagnosis("a", "baixo", 0.02), diagnosis("b", "baixo", null)];
  expect(diagnosesToReview(reports, [])).toEqual([]);
});
