import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { countAttemptsTable } from "@/lib/count-attempts-database";
import {
  MAX_LESSONS,
  VERDICT_CAUSES,
  pastCases,
  type MemoryCount,
  type MemoryShift,
  type Verdict,
} from "@/lib/investigation-memory";
import { verdictsTable } from "@/lib/shift-verdicts-database";

const MEMORY_DAYS = 90;
const ID_BATCH = 100;
const VERDICT_COLUMNS = "shift_id, cause, note, ai_result, decided_at";

type Client = SupabaseClient<Database>;

async function loadCounts(supabase: Client, ids: string[]): Promise<MemoryCount[]> {
  const batches = Array.from({ length: Math.ceil(ids.length / ID_BATCH) }, (_, i) =>
    supabase
      .from("cash_counts")
      .select("shift_id, count_type, total_calculated, notes")
      .in("shift_id", ids.slice(i * ID_BATCH, (i + 1) * ID_BATCH))
      .order("created_at", { ascending: true }),
  );
  const results = await Promise.all(batches);
  return results.flatMap(({ data, error }) => {
    if (error) throw error;
    return data ?? [];
  });
}

async function load(supabase: Client, shift: { id: string; unit_id: string; opened_at: string }) {
  const since = new Date(Date.parse(shift.opened_at) - MEMORY_DAYS * 86_400_000).toISOString();
  const [shiftsRes, verdictsRes, attemptsRes] = await Promise.all([
    supabase
      .from("shifts")
      .select(
        "id, unit_id, opened_at, expected_opening_total, actual_opening_total, expected_closing_total, closing_total, resolution_note",
      )
      .eq("unit_id", shift.unit_id)
      .gte("opened_at", since)
      .lt("opened_at", shift.opened_at)
      .order("opened_at", { ascending: false })
      .limit(500),
    // O veredito do próprio turno fica de fora: a IA apenas o repetiria.
    verdictsTable(supabase)
      .select(VERDICT_COLUMNS)
      .neq("shift_id", shift.id)
      .order("decided_at", { ascending: false })
      .limit(200),
    countAttemptsTable(supabase)
      .select("matched, count_type")
      .eq("shift_id", shift.id)
      .order("created_at", { ascending: true }),
  ]);
  if (shiftsRes.error) throw shiftsRes.error;
  if (verdictsRes.error) throw verdictsRes.error;
  if (attemptsRes.error) throw attemptsRes.error;

  const unitShifts: MemoryShift[] = shiftsRes.data ?? [];
  const verdicts: Verdict[] = verdictsRes.data ?? [];
  const counts = await loadCounts(
    supabase,
    unitShifts.map((s) => s.id),
  );
  return {
    unitShifts,
    attempts: attemptsRes.data ?? [],
    cases: pastCases(unitShifts, counts, verdicts),
    lessons: verdicts.slice(0, MAX_LESSONS).map((v) => ({
      causa: VERDICT_CAUSES[v.cause],
      explicacao: v.note.slice(0, 200),
      diagnosticoDaIa: v.ai_result,
    })),
  };
}

export type InvestigationMemory = Awaited<ReturnType<typeof load>>;

/** A memória melhora o diagnóstico, mas a falta dela nunca o impede. */
export async function loadInvestigationMemory(
  ...args: Parameters<typeof load>
): Promise<InvestigationMemory> {
  try {
    return await load(...args);
  } catch (error) {
    console.error("shift investigation: memory unavailable", error);
    return { unitShifts: [], attempts: [], cases: [], lessons: [] };
  }
}
