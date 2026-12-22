import { describe, expect, test } from "bun:test";
import { buildDreByUnit, buildDreRows, buildDreTotal, monthRange } from "./dre";
import { splitExpenseDescription, withExpenseCategory } from "./expense-categories";

const tx = (o: Partial<Parameters<typeof buildDreTotal>[0][number]>) => ({
  unit_id: "u1",
  transaction_type: "income",
  category: "Serviços",
  payment_method: "Dinheiro" as string | null,
  amount: 0,
  description: null,
  reversed_at: null,
  reverses_transaction_id: null,
  ...o,
});

describe("categoria de despesa", () => {
  test("a categoria é guardada junto da descrição e lida de volta", () => {
    const saved = withExpenseCategory("Limpeza e descartáveis", " Saco de lixo ");
    expect(saved).toBe("[Limpeza e descartáveis] Saco de lixo");
    expect(splitExpenseDescription(saved)).toEqual({
      category: "Limpeza e descartáveis",
      text: "Saco de lixo",
    });
  });

  test("despesa antiga, sem categoria, cai em 'Sem categoria'", () => {
    expect(splitExpenseDescription("Compra de água")).toEqual({
      category: "Sem categoria",
      text: "Compra de água",
    });
  });
});

describe("DRE mensal", () => {
  const transactions = [
    tx({ amount: 100, payment_method: "Dinheiro" }),
    tx({ amount: 200.5, payment_method: "Pix" }),
    tx({ amount: 50, payment_method: "Débito" }),
    tx({ amount: 150, payment_method: "Crédito", unit_id: "u2" }),
    // estornado + estorno: nenhum conta
    tx({ amount: 45, reversed_at: "2026-10-09" }),
    tx({ amount: 45, transaction_type: "expense", reverses_transaction_id: "x" }),
    tx({
      amount: 14.97,
      transaction_type: "expense",
      category: "Despesa",
      payment_method: null,
      description: "[Limpeza e descartáveis] Saco de lixo",
    }),
    tx({
      amount: 20,
      transaction_type: "expense",
      category: "Despesa",
      payment_method: null,
      description: "Compra de água",
    }),
    tx({ amount: 300, transaction_type: "expense", category: "Sangria", payment_method: null }),
    tx({ amount: 33.5, transaction_type: "expense", category: "Troco", payment_method: "Pix" }),
    tx({ amount: 10, transaction_type: "expense", category: "Troco", payment_method: "Dinheiro" }),
  ];
  const withdrawals = [
    { unit_id: "u1", amount: 200, status: "approved" },
    { unit_id: "u1", amount: 80, status: "pending" },
    { unit_id: "u2", amount: 40, status: "disputed" },
  ];

  test("faturamento por forma de pagamento, despesas por categoria e saldo final", () => {
    const u1 = buildDreByUnit(transactions, withdrawals)["u1"]!;
    expect(u1.revenue).toEqual({ Dinheiro: 100, Pix: 200.5, Débito: 50, Crédito: 0, Cellcoins: 0 });
    expect(u1.revenueTotal).toBe(350.5);
    expect(u1.expensesByCategory).toEqual({
      "Limpeza e descartáveis": 14.97,
      "Sem categoria": 20,
    });
    expect(u1.expensesTotal).toBe(34.97);
    expect(u1.netResult).toBe(315.53);
    expect(u1.safeDrops).toBe(300);
    expect(u1.changeViaPix).toBe(33.5);
    expect(u1.withdrawalsPaid).toBe(200);
    expect(u1.withdrawalsOpen).toBe(80);
    expect(u1.finalBalance).toBe(115.53);
  });

  test("o consolidado da rede soma as unidades", () => {
    const total = buildDreTotal(transactions, withdrawals);
    expect(total.revenueTotal).toBe(500.5);
    expect(total.withdrawalsOpen).toBe(120);
    expect(total.finalBalance).toBe(265.53);
  });

  test("as linhas do relatório têm um valor por coluna", () => {
    const byUnit = buildDreByUnit(transactions, withdrawals);
    const rows = buildDreRows([
      byUnit["u1"]!,
      byUnit["u2"]!,
      buildDreTotal(transactions, withdrawals),
    ]);
    const total = rows.find((r) => r.label === "Total do faturamento bruto")!;
    expect(total.values).toEqual([350.5, 150, 500.5]);
  });

  test("o mês segue o horário de Manaus (UTC-4)", () => {
    expect(monthRange("2026-12")).toEqual({
      start: "2026-12-01T04:00:00.000Z",
      endExclusive: "2027-01-01T04:00:00.000Z",
    });
  });
});
