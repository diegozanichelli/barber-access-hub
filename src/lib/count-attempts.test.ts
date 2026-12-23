import { describe, expect, test } from "bun:test";
import {
  attemptDifference,
  groupCountAttempts,
  recountsByPerson,
  type CountAttempt,
} from "./count-attempts";

let id = 0;
function attempt(minute: number, partial: Partial<CountAttempt> = {}): CountAttempt {
  return {
    id: String(++id),
    unit_id: "u1",
    shift_id: "s1",
    count_type: "closing",
    counted_by: "ana",
    counted_total: 100,
    expected_total: 150,
    matched: false,
    created_at: new Date(Date.UTC(2026, 11, 1, 20, minute)).toISOString(),
    ...partial,
  };
}

describe("tentativas de contagem", () => {
  test("junta as tentativas do mesmo turno na ordem em que aconteceram", () => {
    const [sequence, ...rest] = groupCountAttempts([
      attempt(9, { counted_total: 150, matched: true }),
      attempt(1),
      attempt(5, { counted_total: 130 }),
    ]);
    expect(rest).toEqual([]);
    expect(sequence!.attempts.map(attemptDifference)).toEqual([-50, -20, 0]);
    expect(sequence!.matched).toBe(true);
  });

  test("separa etapa, pessoa e turno", () => {
    const rows = [
      attempt(1),
      attempt(2, { count_type: "handover" }),
      attempt(3, { counted_by: "bia" }),
      attempt(4, { shift_id: "s2" }),
    ];
    expect(groupCountAttempts(rows).length).toBe(4);
  });

  test("abertura: recontagem próxima junta; depois de bater ou de horas, separa", () => {
    const opening = { shift_id: null, count_type: "opening" as const };
    const rows = [
      attempt(0, opening),
      attempt(3, { ...opening, matched: true }),
      attempt(10, opening),
      attempt(200, opening),
    ];
    expect(groupCountAttempts(rows).map((s) => s.attempts.length)).toEqual([1, 1, 2]);
  });

  test("por pessoa: compara refeitas com o total, e ignora quem não refez", () => {
    const rows = [
      attempt(1),
      attempt(2),
      attempt(3, { shift_id: "s2", matched: true }),
      attempt(4, { counted_by: "bia", matched: true }),
    ];
    expect(recountsByPerson(groupCountAttempts(rows))).toEqual([
      { countedBy: "ana", total: 2, recounted: 1 },
    ]);
  });

  test("sem valor esperado não inventa diferença", () => {
    expect(attemptDifference(attempt(1, { expected_total: null }))).toBe(null);
  });
});
