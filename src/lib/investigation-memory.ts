import { computeExpectedClosing, type CashWithdrawal } from "@/lib/running-cash";
import {
  brl,
  deservesInvestigation,
  mainDifference,
  manausDateTime,
  manausWeekday,
  shiftDifferences,
  type InvestigationTransaction,
  type MainDifference,
  type Signal,
} from "@/lib/shift-investigation";

/**
 * Memória da investigação: o que já aconteceu na unidade e o que o Auditor
 * confirmou como causa real. Tudo aqui é cálculo fixo, sem IA.
 */

export const VERDICT_CAUSES = {
  domingo_sem_turno: "Movimento de domingo, sem turno aberto",
  venda_errada: "Venda com valor ou forma de pagamento errados",
  venda_nao_lancada: "Venda que não foi lançada",
  saida_nao_lancada: "Despesa ou retirada não lançada, ou lançada errado",
  troco: "Troco",
  erro_contagem: "Erro de contagem",
  erro_app: "Falha do aplicativo",
  sem_explicacao: "Apurado e sem explicação",
  outra: "Outra causa",
} as const;
export type VerdictCause = keyof typeof VERDICT_CAUSES;

export const AI_RESULTS = {
  acertou: "Acertou",
  parcial: "Acertou em parte",
  errou: "Errou",
} as const;
export type AiResult = keyof typeof AI_RESULTS;

export type Verdict = {
  shift_id: string;
  cause: VerdictCause;
  note: string;
  ai_result: AiResult;
  decided_at: string;
};

export type MemoryShift = {
  id: string;
  unit_id: string;
  opened_at: string;
  expected_opening_total: number | string | null;
  actual_opening_total: number | string | null;
  expected_closing_total: number | string | null;
  closing_total: number | string | null;
  resolution_note: string | null;
};

export type MemoryCount = {
  shift_id: string;
  count_type: string;
  total_calculated: number | string;
  notes: string | null;
};

export type PastCase = {
  aberto: string;
  diaDaSemana: string;
  diferenca: MainDifference;
  justificativaDaEquipe: string | null;
  notaDoAuditor: string | null;
  causaConfirmada: string | null;
};

export const MAX_PAST_CASES = 12;
export const MAX_LESSONS = 15;

function clip(text: string | null | undefined): string | null {
  const clean = text?.trim();
  return clean ? clean.slice(0, 200) : null;
}

/** Só a parte escrita pela equipe, sem o prefixo que o app acrescenta. */
function justification(notes: string | null): string | null {
  return clip(
    notes?.replace(/^DIVERGÊNCIA CONFIRMADA APÓS \d+ TENTATIVA\(S\)\. Justificativa: /, ""),
  );
}

/** Divergências relevantes da unidade, com causa confirmada primeiro e depois as mais novas. */
export function pastCases(
  shifts: MemoryShift[],
  counts: MemoryCount[],
  verdicts: Verdict[],
): PastCase[] {
  const verdictOf = new Map(verdicts.map((v) => [v.shift_id, v]));
  const cases = shifts.flatMap((shift) => {
    const own = counts.filter((c) => c.shift_id === shift.id);
    const handover = own.filter((c) => c.count_type === "handover").at(-1);
    const difference = mainDifference(
      shiftDifferences({
        expectedOpening: shift.expected_opening_total,
        actualOpening: shift.actual_opening_total,
        expectedClosing: shift.expected_closing_total,
        closingTotal: shift.closing_total,
        handoverTotal: handover?.total_calculated ?? null,
      }),
    );
    if (!difference || !deservesInvestigation(difference.amount)) return [];
    const type = { abertura: "opening", fechamento: "closing", repasse: "handover" }[
      difference.stage
    ];
    const verdict = verdictOf.get(shift.id);
    return [
      {
        openedAt: shift.opened_at,
        value: {
          aberto: manausDateTime(shift.opened_at),
          diaDaSemana: manausWeekday(shift.opened_at),
          diferenca: difference,
          justificativaDaEquipe: justification(
            own.filter((c) => c.count_type === type).at(-1)?.notes ?? null,
          ),
          notaDoAuditor: clip(shift.resolution_note),
          causaConfirmada: verdict
            ? `${VERDICT_CAUSES[verdict.cause]}: ${clip(verdict.note)}`
            : null,
        } satisfies PastCase,
      },
    ];
  });
  return cases
    .sort(
      (a, b) =>
        Number(b.value.causaConfirmada !== null) - Number(a.value.causaConfirmada !== null) ||
        Date.parse(b.openedAt) - Date.parse(a.openedAt),
    )
    .slice(0, MAX_PAST_CASES)
    .map((c) => c.value);
}

/** Quantas vezes o diagnóstico acertou, entre os casos que o Auditor avaliou. */
export function aiScore(verdicts: Pick<Verdict, "ai_result">[]) {
  const count = (result: AiResult) => verdicts.filter((v) => v.ai_result === result).length;
  return {
    total: verdicts.length,
    acertou: count("acertou"),
    parcial: count("parcial"),
    errou: count("errou"),
  };
}

export function memorySignals(input: {
  shift: Pick<MemoryShift, "actual_opening_total" | "expected_closing_total" | "closing_total">;
  transactions: InvestigationTransaction[];
  /** Com o limite de lançamentos atingido, recalcular daria um valor falso. */
  truncated: boolean;
  withdrawals: CashWithdrawal[];
  attempts: { matched: boolean; count_type: string }[];
  difference: MainDifference | null;
  /** Quando a diferença apareceu: abertura do turno ou contagem do repasse. */
  appearedAt: string | null;
  /** Turnos anteriores da unidade, para saber se ela abre caixa no domingo. */
  unitShifts: Pick<MemoryShift, "opened_at">[];
}): Signal[] {
  const signals: Signal[] = [];
  const { shift, difference } = input;

  if (!input.truncated && shift.expected_closing_total !== null && shift.closing_total !== null) {
    const recorded = Number(shift.expected_closing_total);
    const today = computeExpectedClosing(
      shift.actual_opening_total,
      input.transactions,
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
