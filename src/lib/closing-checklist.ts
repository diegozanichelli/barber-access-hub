export type ChecklistTransaction = {
  transaction_type: string;
  payment_method: string | null;
  category?: string | null;
  photo_url: string | null;
  pix_status?: string | null;
  reverses_transaction_id?: string | null;
  reversed_at?: string | null;
};

export type ChecklistWithdrawal = { status: string };

export type ClosingPendency = {
  key: "missing_receipt" | "pix_pending" | "withdrawal_pending" | "withdrawal_disputed";
  count: number;
  label: string;
};

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** Mesma regra do painel do Auditor: Pix e saídas exigem foto; troco em dinheiro não. */
function receiptRequired(t: ChecklistTransaction): boolean {
  if (t.payment_method === "Pix") return true;
  if (t.transaction_type === "income") return false;
  return t.category !== "Troco";
}

/**
 * Pendências que o atendente deve ver antes de fechar o turno. É só um aviso:
 * não impede o fechamento. Lançamentos estornados não contam.
 */
export function closingPendencies(
  transactions: ChecklistTransaction[] = [],
  withdrawals: ChecklistWithdrawal[] = [],
): ClosingPendency[] {
  const active = transactions.filter((t) => !t.reversed_at && !t.reverses_transaction_id);
  const missing = active.filter((t) => !t.photo_url && receiptRequired(t)).length;
  const pixPending = active.filter((t) => t.pix_status === "pending").length;
  const waiting = withdrawals.filter((w) => w.status === "pending").length;
  const disputed = withdrawals.filter((w) => w.status === "disputed").length;

  const result: ClosingPendency[] = [];
  if (missing > 0) {
    result.push({
      key: "missing_receipt",
      count: missing,
      label: `${missing} ${plural(missing, "lançamento sem foto do comprovante", "lançamentos sem foto do comprovante")}`,
    });
  }
  if (pixPending > 0) {
    result.push({
      key: "pix_pending",
      count: pixPending,
      label: `${pixPending} Pix aguardando aprovação do gestor`,
    });
  }
  if (waiting > 0) {
    result.push({
      key: "withdrawal_pending",
      count: waiting,
      label: `${waiting} ${plural(waiting, "retirada de sócio aguardando confirmação", "retiradas de sócio aguardando confirmação")}`,
    });
  }
  if (disputed > 0) {
    result.push({
      key: "withdrawal_disputed",
      count: disputed,
      label: `${disputed} ${plural(disputed, "retirada de sócio contestada", "retiradas de sócio contestadas")}`,
    });
  }
  return result;
}
