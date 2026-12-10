import { splitExpenseDescription, sortExpenseCategories } from "./expense-categories";

/** Manaus é UTC−4 o ano inteiro; o mês do relatório é o mês de Manaus. */
const MANAUS_OFFSET = "-04:00";

export const DRE_METHODS = ["Dinheiro", "Pix", "Débito", "Crédito", "Cellcoins"] as const;
export type DreMethod = (typeof DRE_METHODS)[number];

export const DRE_METHOD_LABEL: Record<DreMethod, string> = {
  Dinheiro: "Dinheiro",
  Pix: "Pix",
  Débito: "Cartão de débito",
  Crédito: "Cartão de crédito",
  Cellcoins: "Cellcoins",
};

export type DreTransaction = {
  unit_id: string;
  transaction_type: string;
  category: string;
  payment_method: string | null;
  amount: number | string;
  description: string | null;
  reversed_at: string | null;
  reverses_transaction_id: string | null;
};

export type DreWithdrawal = { unit_id: string; amount: number | string; status: string };

export type DreSummary = {
  revenue: Record<DreMethod, number>;
  revenueTotal: number;
  expensesByCategory: Record<string, number>;
  expensesTotal: number;
  safeDrops: number;
  changeViaPix: number;
  withdrawalsPaid: number;
  withdrawalsOpen: number;
  /** Faturamento bruto − despesas da gaveta. */
  netResult: number;
  /** Resultado − retiradas já confirmadas pelos sócios. */
  finalBalance: number;
};

/** Intervalo [início, fim) em UTC que cobre o mês "AAAA-MM" de Manaus. */
export function monthRange(month: string): { start: string; endExclusive: string } {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  const year = Number(match?.[1]);
  const m = Number(match?.[2]);
  if (!match || m < 1 || m > 12) throw new Error("Selecione um mês válido.");
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
  return {
    start: new Date(`${month}-01T00:00:00.000${MANAUS_OFFSET}`).toISOString(),
    endExclusive: new Date(`${next}-01T00:00:00.000${MANAUS_OFFSET}`).toISOString(),
  };
}

const cents = (v: number | string) => Math.round(Number(v ?? 0) * 100) || 0;

type Acc = {
  revenue: Record<DreMethod, number>;
  expenses: Record<string, number>;
  safeDrops: number;
  changeViaPix: number;
  paid: number;
  open: number;
};

function emptyAcc(): Acc {
  return {
    revenue: { Dinheiro: 0, Pix: 0, Débito: 0, Crédito: 0, Cellcoins: 0 },
    expenses: {},
    safeDrops: 0,
    changeViaPix: 0,
    paid: 0,
    open: 0,
  };
}

function finish(acc: Acc): DreSummary {
  const revenueCents = DRE_METHODS.reduce((s, m) => s + acc.revenue[m], 0);
  const expenseCents = Object.values(acc.expenses).reduce((s, v) => s + v, 0);
  const net = revenueCents - expenseCents;
  return {
    revenue: Object.fromEntries(DRE_METHODS.map((m) => [m, acc.revenue[m] / 100])) as Record<
      DreMethod,
      number
    >,
    revenueTotal: revenueCents / 100,
    expensesByCategory: Object.fromEntries(
      Object.entries(acc.expenses).map(([k, v]) => [k, v / 100]),
    ),
    expensesTotal: expenseCents / 100,
    safeDrops: acc.safeDrops / 100,
    changeViaPix: acc.changeViaPix / 100,
    withdrawalsPaid: acc.paid / 100,
    withdrawalsOpen: acc.open / 100,
    netResult: net / 100,
    finalBalance: (net - acc.paid) / 100,
  };
}

function accumulate(
  target: (unitId: string) => Acc,
  transactions: DreTransaction[],
  withdrawals: DreWithdrawal[],
) {
  for (const t of transactions) {
    // Lançamento estornado e o próprio estorno se anulam: nenhum dos dois conta.
    if (t.reversed_at || t.reverses_transaction_id) continue;
    const acc = target(t.unit_id);
    const value = cents(t.amount);
    if (t.transaction_type === "income") {
      const method = t.payment_method as DreMethod;
      if (DRE_METHODS.includes(method)) acc.revenue[method] += value;
    } else if (t.category === "Sangria") {
      acc.safeDrops += value;
    } else if (t.category === "Troco") {
      // Troco não é despesa: a venda já foi lançada pelo valor real.
      if (t.payment_method === "Pix") acc.changeViaPix += value;
    } else if (t.category === "Despesa") {
      const { category } = splitExpenseDescription(t.description);
      acc.expenses[category] = (acc.expenses[category] ?? 0) + value;
    }
  }
  for (const w of withdrawals) {
    const acc = target(w.unit_id);
    if (w.status === "approved") acc.paid += cents(w.amount);
    else acc.open += cents(w.amount);
  }
}

/** Um resumo por unidade (só unidades com movimento aparecem). */
export function buildDreByUnit(
  transactions: DreTransaction[],
  withdrawals: DreWithdrawal[],
): Record<string, DreSummary> {
  const accs: Record<string, Acc> = {};
  accumulate((id) => (accs[id] ??= emptyAcc()), transactions, withdrawals);
  return Object.fromEntries(Object.entries(accs).map(([id, acc]) => [id, finish(acc)]));
}

/** Resumo consolidado de tudo que foi passado (a rede inteira). */
export function buildDreTotal(
  transactions: DreTransaction[],
  withdrawals: DreWithdrawal[],
): DreSummary {
  const acc = emptyAcc();
  accumulate(() => acc, transactions, withdrawals);
  return finish(acc);
}

export const EMPTY_DRE: DreSummary = finish(emptyAcc());

export type DreRow = {
  label: string;
  kind: "section" | "line" | "total" | "result";
  /** Um valor por coluna (unidades na ordem dada, depois o total). Vazio em seções. */
  values: number[];
};

/** Linhas do relatório, iguais na tela, no PDF e no Excel. */
export function buildDreRows(columns: DreSummary[]): DreRow[] {
  const pick = (fn: (s: DreSummary) => number) => columns.map(fn);
  const categories = sortExpenseCategories(
    columns.flatMap((s) => Object.keys(s.expensesByCategory)),
  );
  return [
    { label: "Faturamento bruto", kind: "section", values: [] },
    ...DRE_METHODS.map(
      (m): DreRow => ({
        label: DRE_METHOD_LABEL[m],
        kind: "line",
        values: pick((s) => s.revenue[m]),
      }),
    ),
    { label: "Total do faturamento bruto", kind: "total", values: pick((s) => s.revenueTotal) },
    { label: "Despesas da gaveta", kind: "section", values: [] },
    ...categories.map(
      (c): DreRow => ({
        label: c,
        kind: "line",
        values: pick((s) => s.expensesByCategory[c] ?? 0),
      }),
    ),
    { label: "Total de despesas", kind: "total", values: pick((s) => s.expensesTotal) },
    {
      label: "Resultado do mês (faturamento - despesas)",
      kind: "result",
      values: pick((s) => s.netResult),
    },
    { label: "Dinheiro físico", kind: "section", values: [] },
    { label: "Sangrias enviadas ao cofre", kind: "line", values: pick((s) => s.safeDrops) },
    {
      label: "Retiradas pagas aos sócios (confirmadas)",
      kind: "line",
      values: pick((s) => s.withdrawalsPaid),
    },
    {
      label: "Retiradas aguardando confirmação ou contestadas",
      kind: "line",
      values: pick((s) => s.withdrawalsOpen),
    },
    {
      label: "Troco devolvido via Pix (informativo)",
      kind: "line",
      values: pick((s) => s.changeViaPix),
    },
    {
      label: "Saldo líquido final (resultado - retiradas pagas)",
      kind: "result",
      values: pick((s) => s.finalBalance),
    },
  ];
}
