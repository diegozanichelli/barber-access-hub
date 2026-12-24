import { closingPendencies } from "@/lib/closing-checklist";
import { computeExpectedClosing, type CashWithdrawal } from "@/lib/running-cash";

/**
 * Regras fixas (sem IA) que procuram, nos lançamentos de um turno, as causas
 * mais comuns de diferença no caixa. O resultado alimenta a investigação por
 * IA e também aparece na tela, para o gestor conferir de onde veio cada pista.
 */

const BANKNOTES = [200, 100, 50, 20, 10, 5, 2];
/** Estorno feito a menos de X minutos do fechamento merece atenção. */
export const LATE_REVERSAL_MINUTES = 30;
const MANAUS_OFFSET_HOURS = -4;

export type InvestigationTransaction = {
  id: string;
  transaction_type: string;
  category: string;
  payment_method: string | null;
  amount: number | string;
  client_name?: string | null;
  description?: string | null;
  photo_url: string | null;
  pix_status?: string | null;
  created_at: string;
  reversed_at?: string | null;
  reverses_transaction_id?: string | null;
};

export type InvestigationWithdrawal = {
  amount: number | string;
  status: string;
  source?: string | null;
  created_at: string;
};

export type InvestigationHistoryShift = {
  expected_closing_total: number | string | null;
  closing_total: number | string | null;
};

export type ShiftDifferences = {
  opening: number | null;
  closing: number | null;
  handover: number | null;
};

export type MainDifference = {
  stage: "abertura" | "fechamento" | "repasse";
  amount: number;
  kind: "falta" | "sobra";
};

export type Signal = { key: string; text: string };

export type OperatorHistory = {
  closedShifts: number;
  withDifference: number;
  shortageTotal: number;
  overageTotal: number;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function brl(value: number): string {
  return `R$ ${value.toFixed(2).replace(".", ",")}`;
}

function diff(actual: number | string | null, expected: number | string | null): number | null {
  if (actual === null || expected === null) return null;
  return round2(Number(actual) - Number(expected));
}

/** Hora de Manaus (UTC−4) no formato HH:MM. */
export function manausTime(iso: string): string {
  const date = new Date(new Date(iso).getTime() + MANAUS_OFFSET_HOURS * 3_600_000);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

/** Data e hora de Manaus (UTC−4) no formato DD/MM/AAAA HH:MM. */
export function manausDateTime(iso: string): string {
  const date = new Date(new Date(iso).getTime() + MANAUS_OFFSET_HOURS * 3_600_000);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()} ${manausTime(iso)}`;
}

/** Dia da semana em Manaus, por extenso. */
export function manausWeekday(iso: string): string {
  const date = new Date(new Date(iso).getTime() + MANAUS_OFFSET_HOURS * 3_600_000);
  return date.toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
}

export function shiftDifferences(input: {
  expectedOpening: number | string | null;
  actualOpening: number | string | null;
  expectedClosing: number | string | null;
  closingTotal: number | string | null;
  handoverTotal: number | string | null;
}): ShiftDifferences {
  return {
    opening: diff(input.actualOpening, input.expectedOpening),
    closing: diff(input.closingTotal, input.expectedClosing),
    handover: diff(input.handoverTotal, input.closingTotal),
  };
}

/**
 * A diferença a investigar: a do repasse vence a do fechamento, que vence a da
 * abertura. Centavos só contam se nenhuma etapa tiver diferença relevante, senão
 * R$ 0,10 no repasse esconderia uma falta grande no fechamento.
 */
export function mainDifference(d: ShiftDifferences): MainDifference | null {
  const stages: Array<[MainDifference["stage"], number | null]> = [
    ["repasse", d.handover],
    ["fechamento", d.closing],
    ["abertura", d.opening],
  ];
  const [stage, value] =
    stages.find(([, amount]) => deservesInvestigation(amount)) ??
    stages.find(([, amount]) => amount !== null && Math.abs(amount) >= 0.01) ??
    [];
  if (!stage || !value) return null;
  return { stage, amount: Math.abs(value), kind: value < 0 ? "falta" : "sobra" };
}

export function summarizeHistory(shifts: InvestigationHistoryShift[]): OperatorHistory {
  const result: OperatorHistory = {
    closedShifts: 0,
    withDifference: 0,
    shortageTotal: 0,
    overageTotal: 0,
  };
  for (const shift of shifts) {
    const value = diff(shift.closing_total, shift.expected_closing_total);
    if (value === null) continue;
    result.closedShifts += 1;
    if (Math.abs(value) < 0.01) continue;
    result.withDifference += 1;
    if (value < 0) result.shortageTotal = round2(result.shortageTotal - value);
    else result.overageTotal = round2(result.overageTotal + value);
  }
  return result;
}

function describeTransaction(t: InvestigationTransaction): string {
  const kind = t.transaction_type === "income" ? "Entrada" : t.category;
  const method = t.payment_method ? ` em ${t.payment_method}` : "";
  const state = t.reversed_at ? ", estornado" : t.reverses_transaction_id ? ", é um estorno" : "";
  return `${kind}${method} às ${manausTime(t.created_at)}${state}`;
}

export function detectSignals(input: {
  difference: MainDifference | null;
  transactions: InvestigationTransaction[];
  withdrawals: InvestigationWithdrawal[];
  closedAt: string | null;
  operatorName: string;
  history: OperatorHistory;
}): Signal[] {
  const signals: Signal[] = [];
  const { difference, transactions, withdrawals, closedAt } = input;
  const same = (value: number | string) =>
    difference !== null && Math.abs(Number(value) - difference.amount) < 0.005;

  if (difference) {
    const matches = transactions.filter((t) => !t.reverses_transaction_id && same(t.amount));
    for (const t of matches.slice(0, 5)) {
      signals.push({
        key: "exact_match",
        text: `Um lançamento tem exatamente o valor da ${difference.kind} (${brl(difference.amount)}): ${describeTransaction(t)}.`,
      });
    }
    for (const w of withdrawals.filter((item) => same(item.amount))) {
      signals.push({
        key: "withdrawal_match",
        text:
          (w.source ?? "safe") === "safe"
            ? `Uma retirada de sócio de ${brl(Number(w.amount))} às ${manausTime(w.created_at)} foi registrada como saída do cofre. Se o dinheiro saiu da gaveta, isso explica a ${difference.kind}.`
            : `Uma retirada de sócio de ${brl(Number(w.amount))} às ${manausTime(w.created_at)} tem exatamente o valor da ${difference.kind}.`,
      });
    }
    if (BANKNOTES.some((note) => Math.abs(note - difference.amount) < 0.005)) {
      signals.push({
        key: "banknote",
        text: `A ${difference.kind} é exatamente o valor de uma cédula de ${brl(difference.amount)}: pode ser uma nota ${difference.kind === "falta" ? "que não foi contada" : "contada duas vezes"}.`,
      });
    }
    const cents = Math.round(difference.amount * 100);
    if (cents % 9 === 0 && matches.length === 0) {
      signals.push({
        key: "transposition",
        text: `A ${difference.kind} de ${brl(difference.amount)} é múltipla de 9 centavos, padrão típico de dígitos trocados na digitação (ex.: 54 no lugar de 45).`,
      });
    }
  }

  const reversedCash = transactions.filter(
    (t) => t.reversed_at && t.transaction_type === "income" && t.payment_method === "Dinheiro",
  );
  if (reversedCash.length > 0) {
    const total = round2(reversedCash.reduce((sum, t) => sum + Number(t.amount), 0));
    const late = closedAt
      ? reversedCash.filter((t) => {
          const minutes =
            (new Date(closedAt).getTime() - new Date(t.reversed_at!).getTime()) / 60_000;
          return minutes >= 0 && minutes <= LATE_REVERSAL_MINUTES;
        })
      : [];
    signals.push({
      key: "reversed_cash",
      text: `${reversedCash.length} ${reversedCash.length === 1 ? "venda em dinheiro foi estornada" : "vendas em dinheiro foram estornadas"} neste turno (${brl(total)})${
        late.length > 0
          ? `, ${late.length} nos ${LATE_REVERSAL_MINUTES} minutos antes do fechamento`
          : ""
      }.`,
    });
  }

  const pixChange = transactions.filter(
    (t) =>
      !t.reversed_at &&
      !t.reverses_transaction_id &&
      t.transaction_type !== "income" &&
      t.category === "Troco" &&
      t.payment_method === "Pix",
  );
  if (pixChange.length > 0) {
    const total = round2(pixChange.reduce((sum, t) => sum + Number(t.amount), 0));
    signals.push({
      key: "pix_change",
      text: `${pixChange.length} ${pixChange.length === 1 ? "troco foi devolvido" : "trocos foram devolvidos"} por Pix (${brl(total)}): esse dinheiro deveria ter ficado na gaveta.`,
    });
  }

  for (const pendency of closingPendencies(transactions, withdrawals)) {
    signals.push({ key: pendency.key, text: `${pendency.label}.` });
  }

  const h = input.history;
  if (h.closedShifts > 0) {
    signals.push({
      key: "history",
      text:
        h.withDifference === 0
          ? `Nos 30 dias anteriores, ${input.operatorName} fechou ${h.closedShifts} ${h.closedShifts === 1 ? "turno" : "turnos"}, todos sem diferença.`
          : `Nos 30 dias anteriores, ${input.operatorName} fechou ${h.closedShifts} ${h.closedShifts === 1 ? "turno" : "turnos"}, ${h.withDifference} com diferença (faltas somando ${brl(h.shortageTotal)}, sobras somando ${brl(h.overageTotal)}).`,
    });
  } else {
    signals.push({
      key: "history",
      text: `${input.operatorName} não tem outros fechamentos nos 30 dias anteriores para comparar.`,
    });
  }

  return signals;
}

/** Pistas que dependem do que aconteceu antes ou depois do turno. */
export function memorySignals(input: {
  shift: {
    actual_opening_total: number | string | null;
    expected_closing_total: number | string | null;
    closing_total: number | string | null;
    closed_at?: string | null;
  };
  transactions: InvestigationTransaction[];
  /** Com o limite de lançamentos atingido, recalcular daria um valor falso. */
  truncated: boolean;
  withdrawals: CashWithdrawal[];
  attempts: { matched: boolean; count_type: string }[];
  difference: MainDifference | null;
  /** Quando a diferença apareceu: abertura do turno ou contagem do repasse. */
  appearedAt: string | null;
  /** Turnos anteriores da unidade, para saber se ela abre caixa no domingo. */
  unitShifts: { opened_at: string }[];
}): Signal[] {
  const signals: Signal[] = [];
  const { shift, difference } = input;

  if (!input.truncated && shift.expected_closing_total !== null && shift.closing_total !== null) {
    const recorded = Number(shift.expected_closing_total);
    const today = computeExpectedClosing(
      shift.actual_opening_total,
      // Venda ou despesa com o caixa fechado é lançada depois, neste turno, mas
      // o dinheiro nunca esteve nesta gaveta antes do fechamento.
      input.transactions.filter(
        (t) => !shift.closed_at || Date.parse(t.created_at) <= Date.parse(shift.closed_at),
      ),
      input.withdrawals,
    );
    if (Math.abs(today - recorded) >= 0.01) {
      const left = Math.round((Number(shift.closing_total) - today) * 100) / 100;
      signals.push({
        key: "changed_after_closing",
        text: `Os registros deste turno mudaram depois do fechamento: o esperado era ${brl(recorded)} e, com os lançamentos e retiradas de hoje, seria ${brl(today)}. Com isso, ${
          Math.abs(left) < 0.01
            ? "a diferença do fechamento desaparece"
            : `a diferença do fechamento passa a ser ${left < 0 ? "falta" : "sobra"} de ${brl(Math.abs(left))}`
        }.`,
      });
    }
  }

  const closing = input.attempts.filter((a) => a.count_type === "closing");
  if (closing.length > 1) {
    signals.push({
      key: "recounts",
      text: `O fechamento foi contado ${closing.length} vezes${closing.at(-1)!.matched ? " até bater" : ", e a última contagem não bateu"}.`,
    });
  }

  if (
    difference &&
    difference.stage !== "fechamento" &&
    input.appearedAt &&
    manausWeekday(input.appearedAt) === "segunda-feira" &&
    input.unitShifts.length > 0 &&
    !input.unitShifts.some((s) => manausWeekday(s.opened_at) === "domingo")
  ) {
    signals.push({
      key: "sunday_gap",
      text: "A diferença apareceu ao contar o caixa na segunda-feira, e a unidade não abriu caixa em nenhum domingo dos 90 dias anteriores: dinheiro movimentado no domingo não teria registro.",
    });
  }
  return signals;
}

export type InvestigationReport = {
  risk: "baixo" | "medio" | "alto";
  headline: string;
  findings: string[];
  hypotheses: Array<{ title: string; probability: number; reasoning: string }>;
  actions: string[];
  dataLimits: string;
};

export type InvestigationFacts = {
  unitName: string;
  operatorName: string;
  openedAt: string;
  closedAt: string | null;
  differences: ShiftDifferences;
  difference: MainDifference | null;
  signals: Signal[];
  transactionCount: number;
  /** O que a IA recebeu de memória. Ausente em relatórios antigos. */
  memory?: { cases: number; lessons: number };
};

export type InvestigationResult =
  | {
      ok: true;
      facts: InvestigationFacts;
      report: InvestigationReport;
      generatedAt: string;
      /** Nulo ou ausente se o relatório não foi salvo. */ savedId?: string | null;
    }
  | { ok: false; error: string };

/** Etapas que disparam a análise automática. */
export type InvestigationStage = "fechamento" | "repasse";

/**
 * Diferença (R$) a partir da qual a IA analisa sozinha. É maior que a folga do
 * caixa (COUNT_TOLERANCE) de propósito: centavos de troco continuam registrados
 * como divergência, mas não geram relatório.
 */
export const AUTO_INVESTIGATION_MIN = 1;

export function deservesInvestigation(difference: number | null): boolean {
  return difference !== null && Math.abs(difference) >= AUTO_INVESTIGATION_MIN - 1e-9;
}

/** Uma análise "em andamento" há mais que isso foi interrompida no meio. */
export const STALE_RUN_MINUTES = 5;
/** Espera antes de repetir uma análise que falhou (ex.: sem créditos de IA). */
export const FAILED_RETRY_MINUTES = 60;
export const MAX_AUTO_ATTEMPTS = 5;

/** Etapa a analisar; o repasse vence, porque já inclui o que houve no fechamento. */
export function divergenceStage(d: ShiftDifferences): InvestigationStage | null {
  if (deservesInvestigation(d.handover)) return "repasse";
  if (deservesInvestigation(d.closing)) return "fechamento";
  return null;
}

/** Decide se uma análise automática já registrada pode ser refeita agora. */
export function canRetryInvestigation(
  row: { status: string; attempts: number; started_at: string },
  now: number = Date.now(),
): boolean {
  if (row.status === "done" || row.attempts >= MAX_AUTO_ATTEMPTS) return false;
  const minutes = (now - new Date(row.started_at).getTime()) / 60_000;
  return minutes >= (row.status === "running" ? STALE_RUN_MINUTES : FAILED_RETRY_MINUTES);
}
