export type PendingKind = "requests" | "users" | "withdrawals" | "pix";

/** Ordem da fila: o que costuma ser pouco vem antes, para o Pix não esconder. */
export const PENDING_KINDS: { kind: PendingKind; label: string }[] = [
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
