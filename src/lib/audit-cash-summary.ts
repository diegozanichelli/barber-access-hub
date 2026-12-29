import type { CashTransaction } from "./running-cash";

export function auditCashSummary(transactions: CashTransaction[]) {
  const active = transactions.filter((t) => !t.reversed_at && !t.reverses_transaction_id);
  const sum = (rows: CashTransaction[]) =>
    Math.round(rows.reduce((total, t) => total + Number(t.amount), 0) * 100) / 100;
  return {
    cashIncomeTotal: sum(
      active.filter((t) => t.transaction_type === "income" && t.payment_method === "Dinheiro"),
    ),
    nonCashIncomeTotal: sum(
      active.filter((t) => t.transaction_type === "income" && t.payment_method !== "Dinheiro"),
    ),
    expenseTotal: sum(
      active.filter((t) => t.transaction_type !== "income" && t.category !== "Troco"),
    ),
    pixChangeTotal: sum(
      active.filter(
        (t) =>
          t.transaction_type !== "income" && t.category === "Troco" && t.payment_method === "Pix",
      ),
    ),
  };
}
