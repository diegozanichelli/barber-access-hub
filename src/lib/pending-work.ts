import { deservesInvestigation, type InvestigationFacts } from "@/lib/shift-investigation";

export type PendingKind = "diagnoses" | "movements" | "requests" | "users" | "withdrawals" | "pix";

/** Ordem da fila: o que costuma ser pouco vem antes, para o Pix não esconder. */
export const PENDING_KINDS: { kind: PendingKind; label: string }[] = [
  { kind: "diagnoses", label: "Diagnósticos da IA para revisar" },
  { kind: "movements", label: "Dinheiro com o caixa fechado" },
  { kind: "requests", label: "Edição e exclusão" },
  { kind: "users", label: "Cadastros novos" },
  { kind: "withdrawals", label: "Retiradas de sócio" },
  { kind: "pix", label: "Pix a conferir" },
];

/** `null` = ainda não se sabe (carregando ou falhou); nunca tratar como zero. */
export type PendingCounts = Record<PendingKind, number | null>;

export function pendingTotal(counts: PendingCounts): number {
  return PENDING_KINDS.reduce((sum, { kind }) => sum + (counts[kind] ?? 0), 0);
}

/** Texto curto para o selo da aba; `null` quando não há o que mostrar. */
export function pendingBadge(counts: PendingCounts): string | null {
  const total = pendingTotal(counts);
  if (total === 0) return null;
  return total > 99 ? "99+" : String(total);
}

type Diagnosis = {
  shiftId: string;
  facts: Pick<InvestigationFacts, "difference">;
  report: { risk: string };
};

const RISK_ORDER = ["alto", "medio", "baixo"];

/**
 * Turnos cujo diagnóstico ainda espera a causa real, do maior risco ao menor.
 * Recebe os relatórios do mais novo para o mais antigo. Abaixo do mínimo da
 * análise automática ninguém apura, e cobrar ali só renderia palpites.
 */
export function diagnosesToReview<T extends Diagnosis>(reports: T[], reviewed: string[]): T[][] {
  const done = new Set(reviewed);
  const byShift = new Map<string, T[]>();
  for (const item of reports) {
    if (done.has(item.shiftId)) continue;
    byShift.set(item.shiftId, [...(byShift.get(item.shiftId) ?? []), item]);
  }
  return [...byShift.values()]
    .filter(([latest]) => deservesInvestigation(latest!.facts.difference?.amount ?? null))
    .sort((a, b) => RISK_ORDER.indexOf(a[0]!.report.risk) - RISK_ORDER.indexOf(b[0]!.report.risk));
}
