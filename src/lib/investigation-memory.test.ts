import { describe, expect, test } from "bun:test";
import { aiScore, pastCases, type MemoryShift, type Verdict } from "./investigation-memory";

function shift(id: string, partial: Partial<MemoryShift> = {}): MemoryShift {
  return {
    id,
    unit_id: "u",
    opened_at: "2026-11-23T13:00:00Z", // segunda-feira
    expected_opening_total: 100,
    actual_opening_total: 100,
    expected_closing_total: 200,
    closing_total: 200,
    resolution_note: null,
    ...partial,
  };
}

const verdict = (shift_id: string): Verdict => ({
  shift_id,
  cause: "troco",
  note: "Troco devolvido a mais",
  ai_result: "errou",
  decided_at: "2026-12-01T00:00:00Z",
});

describe("casos anteriores", () => {
  test("ignora turnos sem diferença ou só com centavos", () => {
    expect(pastCases([shift("a"), shift("b", { closing_total: 200.1 })], [], [])).toEqual([]);
  });

  test("traz a justificativa da etapa certa, sem o prefixo do app", () => {
    const [found] = pastCases(
      [shift("a", { closing_total: 150 })],
      [
        { shift_id: "a", count_type: "opening", total_calculated: 100, notes: "abertura" },
        {
          shift_id: "a",
          count_type: "closing",
          total_calculated: 150,
          notes: "DIVERGÊNCIA CONFIRMADA APÓS 2 TENTATIVA(S). Justificativa: faltou lançar",
        },
      ],
      [],
    );
    expect(found!.justificativaDaEquipe).toBe("faltou lançar");
    expect(found!.diferenca).toEqual({ stage: "fechamento", amount: 50, kind: "falta" });
    expect(found!.diaDaSemana).toBe("segunda-feira");
    expect(found!.causaConfirmada).toBe(null);
  });

  test("causa confirmada vem antes de um caso mais novo", () => {
    const cases = pastCases(
      [
        shift("novo", { closing_total: 190, opened_at: "2026-12-10T13:00:00Z" }),
        shift("velho", { closing_total: 150 }),
      ],
      [],
      [verdict("velho")],
    );
    expect(cases.map((c) => c.causaConfirmada)).toEqual(["Troco: Troco devolvido a mais", null]);
  });
});

test("placar da IA", () => {
  expect(aiScore([verdict("a"), { ai_result: "acertou" }])).toEqual({
    total: 2,
    acertou: 1,
    parcial: 0,
    errou: 1,
  });
});
