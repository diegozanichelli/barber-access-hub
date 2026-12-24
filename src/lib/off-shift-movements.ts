import { z } from "zod";
import { COUNT_TOLERANCE, formatBRL } from "@/lib/cash";
import { EXPENSE_CATEGORIES } from "@/lib/expense-categories";
import { INCOME_CATEGORIES } from "@/lib/income-categories";

/** Dinheiro que entrou ou saiu da gaveta com o caixa fechado, informado no repasse. */

export const MAX_MOVEMENTS = 10;

const common = {
  amount: z.number().positive("Informe um valor maior que zero").max(100_000, "Valor alto demais"),
  description: z
    .string()
    .trim()
    .min(5, "Descreva o que aconteceu (mínimo de 5 letras)")
    .max(200, "Descrição longa demais"),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o dia"),
  photo_url: z.string().max(300).nullable(),
};

export const movementSchema = z.discriminatedUnion("transaction_type", [
  z.object({
    transaction_type: z.literal("income"),
    category: z.enum(INCOME_CATEGORIES, { errorMap: () => ({ message: "Escolha a categoria" }) }),
    ...common,
  }),
  z.object({
    transaction_type: z.literal("expense"),
    category: z.enum(EXPENSE_CATEGORIES, { errorMap: () => ({ message: "Escolha a categoria" }) }),
    ...common,
  }),
]);

export const movementsSchema = z.array(movementSchema).max(MAX_MOVEMENTS);

export type OffShiftMovement = z.infer<typeof movementSchema>;

/** Dia no fuso de Manaus, no formato AAAA-MM-DD. */
export function manausDay(date: string | number | Date): string {
  return new Date(new Date(date).getTime() - 4 * 3_600_000).toISOString().slice(0, 10);
}

type Amounts = { transaction_type: string; amount: number | string };

/** Efeito na gaveta: entradas menos saídas. */
export function netEffect(movements: Amounts[]): number {
  const net = movements.reduce(
    (sum, m) => sum + (m.transaction_type === "income" ? 1 : -1) * Number(m.amount),
    0,
  );
  return Math.round(net * 100) / 100;
}

/**
 * Quanto da diferença do repasse sobra sem explicação. Só o Auditor vê: mostrar
 * a quem conta diria o valor exato que falta informar.
 */
export function unexplainedDifference(handoverDifference: number, movements: Amounts[]): number {
  const left = Math.round((handoverDifference - netEffect(movements)) * 100) / 100;
  return Math.abs(left) <= COUNT_TOLERANCE + 1e-9 ? 0 : left;
}

/** Observação da contagem; é por ela que o histórico e a IA ficam sabendo. */
export function divergenceNote(input: {
  attempts: number;
  reason: string;
  movements: Pick<OffShiftMovement, "transaction_type" | "category" | "amount" | "description">[];
  countNotes: string;
}): string {
  const moved = input.movements
    .map(
      (m) =>
        `${m.transaction_type === "income" ? "entrada" : "saída"} de ${formatBRL(m.amount)} (${m.category}: ${m.description.trim()})`,
    )
    .join("; ");
  return [
    `DIVERGÊNCIA CONFIRMADA APÓS ${input.attempts} TENTATIVA(S). Justificativa: ${
      input.reason.trim() || "Dinheiro movimentado com o caixa fechado"
    }`,
    moved ? `Com o caixa fechado: ${moved}` : "",
    input.countNotes.trim() ? `Observação da contagem: ${input.countNotes.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" | ")
    .slice(0, 500);
}
