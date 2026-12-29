import { expect, test } from "bun:test";
import { auditCashSummary } from "./audit-cash-summary";

test("sangria de 1000 estornada não soma saídas nem outras entradas; correção soma 990", () => {
  const rows = [
    {
      transaction_type: "expense",
      category: "Sangria",
      payment_method: null,
      amount: 1000,
      reversed_at: "2026-12-24",
    },
    {
      transaction_type: "income",
      category: "Sangria",
      payment_method: null,
      amount: 1000,
      reverses_transaction_id: "original",
    },
  ];
  expect(auditCashSummary(rows).expenseTotal).toBe(0);
  expect(auditCashSummary(rows).nonCashIncomeTotal).toBe(0);
  expect(
    auditCashSummary([
      ...rows,
      { transaction_type: "expense", category: "Sangria", payment_method: null, amount: 990 },
    ]).expenseTotal,
  ).toBe(990);
});
