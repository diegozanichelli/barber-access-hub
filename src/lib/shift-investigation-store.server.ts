import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  canRetryInvestigation,
  divergenceStage,
  shiftDifferences,
  type InvestigationResult,
  type InvestigationStage,
} from "@/lib/shift-investigation";
import { runShiftInvestigation } from "@/lib/shift-investigation.server";
import { investigationTable } from "@/lib/shift-investigation-database";

/** Só recupera divergências recentes: não reprocessa o histórico inteiro. */
const CATCH_UP_DAYS = 7;

type Admin = SupabaseClient<Database>;

type ShiftTotals = {
  expected_opening_total: number;
  actual_opening_total: number;
  expected_closing_total: number | null;
  closing_total: number | null;
};

function stageOf(shift: ShiftTotals, handoverTotal: number | null): InvestigationStage | null {
  return divergenceStage(
    shiftDifferences({
      expectedOpening: shift.expected_opening_total,
      actualOpening: shift.actual_opening_total,
      expectedClosing: shift.expected_closing_total,
      closingTotal: shift.closing_total,
      handoverTotal,
    }),
  );
}

/** Reserva a análise para este processo. null = já feita, em andamento ou aguardando. */
async function claim(
  admin: Admin,
  shiftId: string,
  stage: InvestigationStage,
  userId: string,
): Promise<{ id: string; attempts: number } | null> {
  const inserted = await investigationTable(admin)
    .insert({ shift_id: shiftId, stage, origin: "auto", requested_by: userId })
    .select("id, attempts")
    .single();
  if (!inserted.error) return inserted.data;
  if (inserted.error.code !== "23505") throw inserted.error;

  const { data: existing, error } = await investigationTable(admin)
    .select("id, status, attempts, started_at")
    .eq("shift_id", shiftId)
    .eq("stage", stage)
    .eq("origin", "auto")
    .single();
  if (error) throw error;
  if (!canRetryInvestigation(existing)) return null;

  // O filtro por attempts garante que só um dos concorrentes leva a retomada.
  const { data: retried, error: retryError } = await investigationTable(admin)
    .update({
      status: "running",
      attempts: existing.attempts + 1,
      started_at: new Date().toISOString(),
      error: null,
    })
    .eq("id", existing.id)
    .eq("attempts", existing.attempts)
    .neq("status", "done")
    .select("id, attempts")
    .maybeSingle();
  if (retryError) throw retryError;
  return retried;
}

function doneColumns(result: Extract<InvestigationResult, { ok: true }>) {
  return {
    status: "done" as const,
    risk: result.report.risk,
    facts: result.facts as unknown as Json,
    report: result.report as unknown as Json,
    completed_at: result.generatedAt,
    error: null,
  };
}

async function investigateAndSave(
  admin: Admin,
  shiftId: string,
  stage: InvestigationStage,
  userId: string,
): Promise<boolean> {
  const run = await claim(admin, shiftId, stage, userId);
  if (!run) return false;

  let result: InvestigationResult;
  try {
    result = await runShiftInvestigation(admin, shiftId);
  } catch (error) {
    console.error("shift investigation: automatic run failed", error);
    result = { ok: false, error: "Falha inesperada ao analisar o turno." };
  }
  const { error } = await investigationTable(admin)
    .update(result.ok ? doneColumns(result) : { status: "failed", error: result.error })
    .eq("id", run.id)
    .eq("attempts", run.attempts);
  if (error) throw error;
  return result.ok;
}

/** Análise disparada por quem acabou de fechar ou receber o caixa. */
export async function autoInvestigate(
  admin: Admin,
  shiftId: string,
  userId: string,
): Promise<void> {
  const [shiftRes, countsRes] = await Promise.all([
    admin.from("shifts").select("*").eq("id", shiftId).maybeSingle(),
    admin
      .from("cash_counts")
      .select("count_type, counted_by, total_calculated")
      .eq("shift_id", shiftId)
      .order("created_at", { ascending: true }),
  ]);
  if (shiftRes.error) throw shiftRes.error;
  if (countsRes.error) throw countsRes.error;
  const shift = shiftRes.data;
  const counts = countsRes.data ?? [];
  const participated =
    shift?.closed_by === userId || counts.some((count) => count.counted_by === userId);
  if (!shift || !participated) throw new Error("Você não participou deste turno.");

  const handover = counts.filter((count) => count.count_type === "handover").at(-1);
  const stage = stageOf(shift, handover?.total_calculated ?? null);
  if (stage) await investigateAndSave(admin, shiftId, stage, userId);
}

/**
 * Analisa UMA divergência recente que ficou sem relatório — operador fechou o
 * navegador, caiu a internet, faltou crédito. Devolve se gerou um relatório.
 */
export async function catchUpOne(admin: Admin, userId: string): Promise<boolean> {
  const since = new Date(Date.now() - CATCH_UP_DAYS * 86_400_000).toISOString();
  const { data: shifts, error } = await admin
    .from("shifts")
    .select("*")
    .gte("closed_at", since)
    .is("resolved_at", null)
    .order("closed_at", { ascending: false });
  if (error) throw error;
  if (!shifts?.length) return false;

  const ids = shifts.map((shift) => shift.id);
  const [countsRes, runsRes] = await Promise.all([
    admin
      .from("cash_counts")
      .select("shift_id, total_calculated")
      .eq("count_type", "handover")
      .in("shift_id", ids)
      .order("created_at", { ascending: true }),
    investigationTable(admin)
      .select("shift_id, stage, status, attempts, started_at")
      .eq("origin", "auto")
      .in("shift_id", ids),
  ]);
  if (countsRes.error) throw countsRes.error;
  if (runsRes.error) throw runsRes.error;

  const handovers = new Map(
    (countsRes.data ?? []).map((count) => [count.shift_id, count.total_calculated]),
  );
  for (const shift of shifts) {
    const stage = stageOf(shift, handovers.get(shift.id) ?? null);
    if (!stage) continue;
    const run = (runsRes.data ?? []).find(
      (row) => row.shift_id === shift.id && row.stage === stage,
    );
    if (run && !canRetryInvestigation(run)) continue;
    return investigateAndSave(admin, shift.id, stage, userId);
  }
  return false;
}

/** Guarda a análise pedida pelo Auditor. Falhar aqui não esconde o relatório. */
export async function saveManualInvestigation(
  admin: Admin,
  shiftId: string,
  userId: string,
  result: InvestigationResult,
): Promise<string | null> {
  if (!result.ok) return null;
  const { data, error } = await investigationTable(admin)
    .insert({
      shift_id: shiftId,
      stage: divergenceStage(result.facts.differences) ?? "fechamento",
      origin: "manual",
      requested_by: userId,
      ...doneColumns(result),
    })
    .select("id")
    .single();
  if (error) console.error("shift investigation: report not saved", error.message);
  return data?.id ?? null;
}
