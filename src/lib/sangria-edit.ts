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

/** Marca na descrição que liga a sangria corrigida à original estornada. */
export function sangriaRelaunchRef(originalId: string) {
  return `ref. ${originalId.slice(0, 8)}`;
}

export function sangriaRelaunchDescription(originalId: string, reason: string) {
  return `Correção do master (${sangriaRelaunchRef(originalId)}): ${reason.trim()}`;
}

/** Relançar só vale para a sangria original que já foi estornada, nunca para a linha de estorno. */
export function assertSangriaRelaunchable(
  isMaster: boolean,
  transaction: {
    category: string;
    transaction_type: string;
    reversed_at: string | null;
    reverses_transaction_id: string | null;
  } | null,
  alreadyRelaunched: boolean,
) {
  if (!isMaster) throw new Error("Somente o login master pode relançar uma sangria.");
  if (
    !transaction ||
    transaction.category !== "Sangria" ||
    transaction.transaction_type !== "expense" ||
    transaction.reverses_transaction_id
  ) {
    throw new Error("Sangria não encontrada.");
  }
  if (!transaction.reversed_at) {
    throw new Error("Esta sangria não foi estornada. Use Editar sangria para corrigir o valor.");
  }
  if (alreadyRelaunched) {
    throw new Error("Esta sangria já foi relançada com o valor correto.");
  }
}
