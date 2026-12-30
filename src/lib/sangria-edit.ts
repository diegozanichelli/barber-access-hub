import { z } from "zod";

export const sangriaEditSchema = z.object({
  transactionId: z.string().uuid(),
  amount: z
    .number()
    .positive()
    .max(1_000_000)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
      "Informe um valor com até duas casas decimais.",
    ),
  reason: z.string().trim().min(5).max(500),
});

export function assertSangriaEditable(
  isMaster: boolean,
  transaction: {
    category: string;
    transaction_type: string;
    reversed_at: string | null;
    reverses_transaction_id: string | null;
  } | null,
) {
  if (!isMaster) throw new Error("Somente o login master pode editar uma sangria.");
  if (
    !transaction ||
    transaction.category !== "Sangria" ||
    transaction.transaction_type !== "expense"
  ) {
    throw new Error("Sangria não encontrada.");
  }
  if (transaction.reversed_at || transaction.reverses_transaction_id) {
    throw new Error("Esta sangria foi estornada. O histórico não pode ser editado.");
  }
}
