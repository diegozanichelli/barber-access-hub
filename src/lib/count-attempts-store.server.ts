import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { calculateTotal, type CashQuantities } from "@/lib/cash";
import type { CountType } from "@/lib/count-attempts";
import { countAttemptsTable } from "@/lib/count-attempts-database";

type Attempt = {
  countType: CountType;
  countedBy: string;
  quantities: CashQuantities;
  matched: boolean;
} & (
  | { unitId: string; shiftId: string | null; expected: number | null }
  // Fechamento: a conferência central do banco não devolve o esperado nem a unidade.
  | { shiftId: string; unitId?: never; expected?: never }
);

async function closingContext(shiftId: string) {
  const [shift, expected] = await Promise.all([
    supabaseAdmin.from("shifts").select("unit_id").eq("id", shiftId).single(),
    supabaseAdmin.rpc("shift_expected_cash", { _shift_id: shiftId }),
  ]);
  if (shift.error) throw shift.error;
  return {
    unitId: shift.data.unit_id,
    expected: expected.error ? null : Number(expected.data ?? 0),
  };
}

/** Falha ao registrar nunca impede a equipe de contar o caixa: só vai para o log. */
export async function recordCountAttempt(attempt: Attempt): Promise<void> {
  try {
    const { unitId, expected } =
      attempt.unitId === undefined ? await closingContext(attempt.shiftId) : attempt;
    const { error } = await countAttemptsTable(supabaseAdmin).insert({
      unit_id: unitId,
      shift_id: attempt.shiftId,
      count_type: attempt.countType,
      counted_by: attempt.countedBy,
      quantities: attempt.quantities,
      counted_total: calculateTotal(attempt.quantities),
      expected_total: expected,
      matched: attempt.matched,
    });
    if (error) throw error;
  } catch (error) {
    console.error("cash count attempt: not recorded", error);
  }
}
