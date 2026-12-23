import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { aiScore } from "@/lib/investigation-memory";
import { verdictsTable } from "@/lib/shift-verdicts-database";

export const SHIFT_VERDICTS_KEY = "shift-verdicts";

export function useShiftVerdict(shiftId: string) {
  return useQuery({
    queryKey: [SHIFT_VERDICTS_KEY, shiftId],
    queryFn: async () => {
      const { data, error } = await verdictsTable(supabase)
        .select("shift_id, cause, note, ai_result, decided_at")
        .eq("shift_id", shiftId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Placar dos últimos casos avaliados pelo Auditor. */
export function useAiScore() {
  return useQuery({
    queryKey: [SHIFT_VERDICTS_KEY, "score"],
    queryFn: async () => {
      const { data, error } = await verdictsTable(supabase)
        .select("ai_result")
        .order("decided_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return aiScore(data ?? []);
    },
  });
}
