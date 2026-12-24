import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SHIFT_VERDICTS_KEY } from "@/hooks/use-shift-verdicts";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/fetch-all-pages";
import { diagnosesToReview } from "@/lib/pending-work";
import type { InvestigationFacts, InvestigationReport } from "@/lib/shift-investigation";
import { catchUpInvestigations } from "@/lib/shift-investigation.functions";
import { investigationTable } from "@/lib/shift-investigation-database";
import { verdictsTable } from "@/lib/shift-verdicts-database";

export const SAVED_INVESTIGATIONS_KEY = "saved-investigations";
const RECENT_DAYS = 7;
const CATCH_UP_INTERVAL_MS = 120_000;

export type SavedInvestigation = {
  id: string;
  shiftId: string;
  origin: string;
  facts: InvestigationFacts;
  report: InvestigationReport;
  generatedAt: string;
};

type Row = {
  id: string;
  shift_id: string;
  origin: string;
  facts: unknown;
  report: unknown;
  completed_at: string | null;
};

const COLUMNS = "id, shift_id, origin, facts, report, completed_at";

function toSaved(row: Row): SavedInvestigation {
  return {
    id: row.id,
    shiftId: row.shift_id,
    origin: row.origin,
    facts: row.facts as InvestigationFacts,
    report: row.report as InvestigationReport,
    generatedAt: row.completed_at!,
  };
}

/** Relatórios guardados por turno, do mais novo para o mais antigo. */
export function useSavedInvestigations(shiftIds: string[]) {
  return useQuery({
    queryKey: [SAVED_INVESTIGATIONS_KEY, "shifts", shiftIds],
    enabled: shiftIds.length > 0,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await investigationTable(supabase)
        .select(COLUMNS)
        .eq("status", "done")
        .in("shift_id", shiftIds)
        .order("completed_at", { ascending: false });
      if (error) throw error;
      const byShift: Record<string, SavedInvestigation[]> = {};
      for (const row of data ?? []) (byShift[row.shift_id] ??= []).push(toSaved(row));
      return byShift;
    },
  });
}

/** Todos os diagnósticos que ainda esperam a causa real; não expiram com o tempo. */
export function useDiagnosesToReview() {
  const reports = useQuery({
    queryKey: [SAVED_INVESTIGATIONS_KEY, "all"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const rows = await fetchAllPages<Row>((from, to) =>
        investigationTable(supabase)
          .select(COLUMNS)
          .eq("status", "done")
          .order("completed_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
      return rows.map(toSaved);
    },
  });
  const reviewed = useQuery({
    queryKey: [SHIFT_VERDICTS_KEY, "reviewed"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const rows = await fetchAllPages<{ shift_id: string }>((from, to) =>
        verdictsTable(supabase).select("shift_id").order("shift_id").range(from, to),
      );
      return rows.map((row) => row.shift_id);
    },
  });
  return {
    data:
      reports.data && reviewed.data ? diagnosesToReview(reports.data, reviewed.data) : undefined,
    isError: reports.isError || reviewed.isError,
    error: reports.error ?? reviewed.error,
  };
}

/** O relatório mais novo de cada turno analisado nos últimos dias. */
export function useRecentInvestigations() {
  return useQuery({
    queryKey: [SAVED_INVESTIGATIONS_KEY, "recent"],
    refetchInterval: 30_000,
    queryFn: async () => {
      const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
      const { data, error } = await investigationTable(supabase)
        .select(COLUMNS)
        .eq("status", "done")
        .gte("completed_at", since)
        .order("completed_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      const byShift = new Map<string, SavedInvestigation[]>();
      for (const row of data ?? []) {
        const saved = toSaved(row);
        byShift.set(saved.shiftId, [...(byShift.get(saved.shiftId) ?? []), saved]);
      }
      return [...byShift.values()];
    },
  });
}

/**
 * Enquanto o painel do Auditor está aberto, gera os relatórios que o disparo
 * no fechamento não conseguiu concluir. O servidor faz um por chamada.
 */
export function useInvestigationCatchUp() {
  const queryClient = useQueryClient();
  const catchUp = useServerFn(catchUpInvestigations);
  useQuery({
    queryKey: ["investigation-catch-up"],
    refetchInterval: CATCH_UP_INTERVAL_MS,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const result = await catchUp();
      if (result.generated) {
        await queryClient.invalidateQueries({ queryKey: [SAVED_INVESTIGATIONS_KEY] });
      }
      return result;
    },
  });
}
