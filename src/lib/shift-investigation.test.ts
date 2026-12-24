import { describe, expect, test } from "bun:test";
import {
  canRetryInvestigation,
  divergenceStage,
  detectSignals,
  mainDifference,
  manausTime,
  memorySignals,
  shiftDifferences,
  summarizeHistory,
  type InvestigationTransaction,
} from "./shift-investigation";

const noHistory = { closedShifts: 0, withDifference: 0, shortageTotal: 0, overageTotal: 0 };

function tx(partial: Partial<InvestigationTransaction>): InvestigationTransaction {
  return {
    id: "t",
    transaction_type: "income",
    category: "Serviço",
    payment_method: "Dinheiro",
    amount: 50,
    photo_url: "x",
    created_at: "2026-12-01T20:00:00Z",
    ...partial,
  };
}

describe("shift investigation", () => {
  test("the handover difference wins over the closing one", () => {
    const d = shiftDifferences({
      expectedOpening: 100,
      actualOpening: 100,
      expectedClosing: 500,
      closingTotal: 495,
      handoverTotal: 415,
    });
    expect(d).toEqual({ opening: 0, closing: -5, handover: -80 });
    expect(mainDifference(d)).toEqual({ stage: "repasse", amount: 80, kind: "falta" });
  });

  test("no difference means nothing to chase", () => {
    const d = shiftDifferences({
      expectedOpening: 100,
      actualOpening: 100,
      expectedClosing: 300,
      closingTotal: 300,
      handoverTotal: null,
    });
    expect(mainDifference(d)).toBe(null);
  });

  test("flags a reversed cash sale with the exact missing amount, close to closing", () => {
    const signals = detectSignals({
      difference: { stage: "fechamento", amount: 85, kind: "falta" },
      transactions: [
        tx({ amount: 85, reversed_at: "2026-12-02T01:14:00Z" }),
        tx({ id: "r", amount: 85, reverses_transaction_id: "t" }),
        tx({ id: "o", amount: 40 }),
      ],
      withdrawals: [],
      closedAt: "2026-12-02T01:28:00Z",
      operatorName: "Ana",
      history: noHistory,
    });
    const keys = signals.map((s) => s.key);
    expect(keys.filter((k) => k === "exact_match").length).toBe(1);
    expect(keys.includes("reversed_cash")).toBe(true);
    const reversed = signals.find((s) => s.key === "reversed_cash");
    expect(reversed?.text.includes("30 minutos antes do fechamento")).toBe(true);
  });

  test("a shortage equal to one banknote is flagged", () => {
    const signals = detectSignals({
      difference: { stage: "fechamento", amount: 100, kind: "falta" },
      transactions: [],
      withdrawals: [],
      closedAt: null,
      operatorName: "Ana",
      history: noHistory,
    });
    expect(signals.some((s) => s.key === "banknote")).toBe(true);
  });

  test("a partner withdrawal booked on the safe with the missing amount is flagged", () => {
    const signals = detectSignals({
      difference: { stage: "fechamento", amount: 1000, kind: "falta" },
      transactions: [],
      withdrawals: [
        { amount: 1000, status: "approved", source: "safe", created_at: "2026-12-01T21:45:00Z" },
      ],
      closedAt: null,
      operatorName: "Duda",
      history: noHistory,
    });
    const hit = signals.find((s) => s.key === "withdrawal_match");
    expect(hit?.text.includes("saída do cofre")).toBe(true);
  });

  test("operator history counts shortages and overages separately", () => {
    expect(
      summarizeHistory([
        { expected_closing_total: 100, closing_total: 100 },
        { expected_closing_total: 100, closing_total: 80 },
        { expected_closing_total: 100, closing_total: 70 },
        { expected_closing_total: 100, closing_total: 100.5 },
        { expected_closing_total: null, closing_total: null },
      ]),
    ).toEqual({ closedShifts: 4, withDifference: 3, shortageTotal: 50, overageTotal: 0.5 });
  });

  test("times are shown in Manaus time", () => {
    expect(manausTime("2026-12-02T01:14:00Z")).toBe("21:14");
  });
});

describe("automatic investigation", () => {
  test("only differences of R$ 1 or more start an analysis", () => {
    expect(divergenceStage({ opening: 0, closing: 0.99, handover: -0.55 })).toBe(null);
    expect(divergenceStage({ opening: 0, closing: 1, handover: null })).toBe("fechamento");
    expect(divergenceStage({ opening: 0, closing: -1, handover: null })).toBe("fechamento");
    expect(divergenceStage({ opening: 40, closing: 0, handover: null })).toBe(null);
  });

  test("a handover divergence gets its own analysis", () => {
    expect(divergenceStage({ opening: 0, closing: -45, handover: null })).toBe("fechamento");
    expect(divergenceStage({ opening: 0, closing: -45, handover: 0 })).toBe("fechamento");
    expect(divergenceStage({ opening: 0, closing: 0, handover: -20 })).toBe("repasse");
  });

  test("cents at the handover do not hide a large closing shortage", () => {
    const d = { opening: 0, closing: -950, handover: -0.1 };
    expect(divergenceStage(d)).toBe("fechamento");
    expect(mainDifference(d)).toEqual({ stage: "fechamento", amount: 950, kind: "falta" });
    expect(mainDifference({ opening: 0, closing: 0, handover: 0.1 })).toEqual({
      stage: "repasse",
      amount: 0.1,
      kind: "sobra",
    });
  });

  test("retries interrupted and failed runs, never finished ones", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    const can = (status: string, minutes: number, attempts = 1) =>
      canRetryInvestigation({ status, attempts, started_at: at(minutes) }, now);
    expect(can("running", 1)).toBe(false);
    expect(can("running", 6)).toBe(true);
    expect(can("failed", 6)).toBe(false);
    expect(can("failed", 61)).toBe(true);
    expect(can("failed", 61, 5)).toBe(false);
    expect(can("done", 600)).toBe(false);
  });
});

describe("pistas da memória", () => {
  const closed = (partial = {}) => ({
    actual_opening_total: 100,
    expected_closing_total: 200,
    closing_total: 200,
    ...partial,
  });
  const base = {
    shift: closed(),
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
      shift: closed({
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

  test("venda com o caixa fechado, lançada depois, não mexe no fechamento", () => {
    const sale: InvestigationTransaction = {
      id: "t1",
      transaction_type: "income",
      category: "Serviços",
      payment_method: "Dinheiro",
      amount: 80,
      photo_url: null,
      created_at: "2026-12-24T04:05:46.5+00:00",
    };
    const shift = {
      ...closed({ expected_closing_total: 100 }),
      closed_at: "2026-12-24T04:05:45.123456+00:00",
    };
    expect(keys({ shift, transactions: [sale] })).toEqual([]);
    expect(
      keys({ shift, transactions: [{ ...sale, created_at: "2026-12-24T03:00:00+00:00" }] }),
    ).toEqual(["changed_after_closing"]);
  });

  test("nada mudou depois do fechamento: sem pista", () => {
    expect(keys({ shift: closed({ expected_closing_total: 100 }) })).toEqual([]);
  });

  test("domingo: só ao contar na segunda e se a unidade não abre aos domingos", () => {
    const input = {
      shift: closed({ expected_closing_total: 100 }),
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
    const shiftOk = closed({ expected_closing_total: 100 });
    const attempt = { matched: false, count_type: "closing" };
    expect(keys({ shift: shiftOk, attempts: [attempt] })).toEqual([]);
    expect(keys({ shift: shiftOk, attempts: [attempt, attempt] })).toEqual(["recounts"]);
  });
});
