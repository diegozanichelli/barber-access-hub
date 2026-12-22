/**
 * Categorias rápidas das despesas da gaveta. A categoria é gravada no início
 * da descrição do lançamento, entre colchetes ("[Limpeza e descartáveis] Saco
 * de lixo"), para o relatório mensal somar por categoria.
 */
export const EXPENSE_CATEGORIES = [
  "Limpeza e descartáveis",
  "Copa e bebidas",
  "Lanche/alimentação",
  "Manutenção predial",
  "Adiantamento de comissão",
  "Diária/pagamento de serviço",
  "Transporte e entregas",
  "Outros",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Rótulo das despesas lançadas antes de existirem categorias. */
export const UNCATEGORIZED_EXPENSE = "Sem categoria";

export function withExpenseCategory(category: string, description: string): string {
  return `[${category}] ${description.trim()}`;
}

export function splitExpenseDescription(description: string | null | undefined): {
  category: string;
  text: string;
} {
  const match = (description ?? "").match(/^\[([^\]]{2,60})\]\s*([\s\S]*)$/);
  if (!match) return { category: UNCATEGORIZED_EXPENSE, text: (description ?? "").trim() };
  return { category: (match[1] ?? "").trim(), text: (match[2] ?? "").trim() };
}

/** Ordem de exibição: categorias da lista, depois as desconhecidas, por fim "Sem categoria". */
export function sortExpenseCategories(categories: string[]): string[] {
  const rank = (c: string) => {
    if (c === UNCATEGORIZED_EXPENSE) return 1000;
    const i = (EXPENSE_CATEGORIES as readonly string[]).indexOf(c);
    return i >= 0 ? i : 500;
  };
  return [...new Set(categories)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "pt-BR"));
}
