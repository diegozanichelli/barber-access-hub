import {
  deservesInvestigation,
  mainDifference,
  manausDateTime,
  manausWeekday,
  shiftDifferences,
  type MainDifference,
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
