import { describe, expect, test } from "bun:test";
import {
  aiScore,
  memorySignals,
  pastCases,
  type MemoryShift,
  type Verdict,
} from "./investigation-memory";
import type { InvestigationTransaction } from "./shift-investigation";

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

describe("pistas da memória", () => {
  const base = {
    shift: shift("a"),
    transactions: [] as InvestigationTransaction[],
    truncated: false,
    withdrawals: [],
    attempts: [],
    difference: null,
    appearedAt: null,
    unitShifts: [],
  };
  const keys = (input: Partial<Parameters<typeof memorySignals>[0]>) =>
    memorySignals({ ...base, ...input }).map((s) => s.key);

  test("caso real: retirada corrigida para gaveta troca falta de 950 por sobra de 50", () => {
    const input = {
      shift: shift("a", {
        actual_opening_total: 1200,
        expected_closing_total: 1200,
        closing_total: 250,
      }),
      withdrawals: [{ amount: 1000, source: "drawer", status: "approved" }],
    };
    const [signal] = memorySignals({ ...base, ...input });
    expect(signal!.key).toBe("changed_after_closing");
    expect(signal!.text.includes("sobra de R$ 50,00")).toBe(true);
    // Lista cortada daria um recálculo falso.
    expect(keys({ ...input, truncated: true })).toEqual([]);
  });

  test("nada mudou depois do fechamento: sem pista", () => {
    expect(keys({ shift: shift("a", { expected_closing_total: 100 }) })).toEqual([]);
  });

  test("domingo: só ao contar na segunda e se a unidade não abre aos domingos", () => {
    const input = {
      shift: shift("a", { expected_closing_total: 100 }),
      difference: { stage: "abertura" as const, amount: 150, kind: "falta" as const },
      appearedAt: "2026-11-23T13:00:00Z",
      unitShifts: [{ opened_at: "2026-11-21T13:00:00Z" }],
    };
    expect(keys(input)).toEqual(["sunday_gap"]);
    expect(
      keys({ ...input, difference: { stage: "repasse", amount: 150, kind: "falta" } }),
    ).toEqual(["sunday_gap"]);
    expect(keys({ ...input, appearedAt: "2026-11-24T13:00:00Z" })).toEqual([]);
    expect(keys({ ...input, unitShifts: [{ opened_at: "2026-11-15T13:00:00Z" }] })).toEqual([]);
    expect(keys({ ...input, unitShifts: [] })).toEqual([]);
    expect(
      keys({ ...input, difference: { stage: "fechamento", amount: 150, kind: "falta" } }),
    ).toEqual([]);
  });

  test("recontagem do fechamento vira pista; uma contagem só, não", () => {
    const shiftOk = shift("a", { expected_closing_total: 100 });
    const attempt = { matched: false, count_type: "closing" };
    expect(keys({ shift: shiftOk, attempts: [attempt] })).toEqual([]);
    expect(keys({ shift: shiftOk, attempts: [attempt, attempt] })).toEqual(["recounts"]);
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
