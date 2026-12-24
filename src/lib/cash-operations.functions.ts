import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  calculateTotal,
  countMatchesExpected,
  COUNT_TOLERANCE,
  type CashQuantities,
} from "@/lib/cash";
import { computeExpectedClosing } from "@/lib/running-cash";
import { movementsSchema } from "@/lib/off-shift-movements";
import { movementsClient } from "@/lib/off-shift-movements-database";
import { deservesInvestigation } from "@/lib/shift-investigation";

const quantity = z.number().int().min(0).max(1_000_000);
const quantitiesSchema = z.object({
  notes_200: quantity,
  notes_100: quantity,
  notes_50: quantity,
  notes_20: quantity,
  notes_10: quantity,
  notes_5: quantity,
  notes_2: quantity,
  coins_1: quantity,
  coins_050: quantity,
  coins_025: quantity,
  coins_010: quantity,
  coins_005: quantity,
});

const openShiftSchema = z.object({
  unitId: z.string().uuid(),
  quantities: quantitiesSchema,
  notes: z.string().trim().max(500),
});

const closeShiftSchema = z.object({
  shiftId: z.string().uuid(),
  quantities: quantitiesSchema,
  notes: z.string().trim().max(500),
});

const receiveHandoverSchema = z.object({
  pendingShiftId: z.string().uuid(),
  quantities: quantitiesSchema,
  notes: z.string().trim().max(500),
  movements: movementsSchema.default([]),
});

const countCheckSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("opening"), unitId: z.string().uuid(), quantities: quantitiesSchema }),
  z.object({
    mode: z.literal("closing"),
    shiftId: z.string().uuid(),
    quantities: quantitiesSchema,
  }),
  z.object({
    mode: z.literal("handover"),
    pendingShiftId: z.string().uuid(),
    quantities: quantitiesSchema,
  }),
]);

type RpcResult = PromiseLike<{
  data: unknown;
  error: { code?: string; message: string } | null;
}>;

function isMissingRpc(error: { code?: string; message: string } | null) {
  return error?.code === "PGRST202" || Boolean(error?.message.includes("schema cache"));
}

async function expectedOpeningTotal(supabase: SupabaseClient<Database>, unitId: string) {
  // The versioned RPC avoids accidentally trusting the first carry-over repair
  // that only inspected deletions from the immediately preceding shift.
  const { data, error } = await supabase.rpc("unit_expected_opening_total_v2", {
    _unit_id: unitId,
  });
  if (!error) return Number(data ?? 0);
  if (!isMissingRpc(error)) throw error;

  // Deployment-safe fallback: at least remove deleted rows from the latest
  // shift immediately while the v2 migration is still being published.
  const { data: previous, error: previousError } = await supabase
    .from("shifts")
    .select("id, actual_opening_total")
    .eq("unit_id", unitId)
    .eq("status", "closed")
    .not("closing_total", "is", null)
    .order("closed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (previousError) throw previousError;
  if (!previous) return 0;

  const { data: transactions, error: transactionsError } = await supabase
    .from("transactions")
    .select(
      "transaction_type, payment_method, category, amount, reverses_transaction_id, reversed_at",
    )
    .eq("shift_id", previous.id);
  if (transactionsError) throw transactionsError;

  return computeExpectedClosing(previous.actual_opening_total, transactions ?? []);
}

/**
 * Contagem cega: responde só se bateu ou não. O valor esperado e até o sentido
 * da diferença (a mais/a menos) ficam no servidor, porque qualquer dica permite
 * ajustar os números até bater. Toda tentativa é registrada para a Auditoria.
 */
export const checkCountDivergence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => countCheckSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { recordCountAttempt } = await import("@/lib/count-attempts-store.server");
    const quantities = data.quantities as CashQuantities;
    let expected: number;
    let unitId: string;
    let shiftId: string | null = null;

    if (data.mode === "opening") {
      const { data: profile, error: profileError } = await context.supabase
        .from("profiles")
        .select("unit_id, status")
        .eq("id", context.userId)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile?.status !== "approved" || profile.unit_id !== data.unitId) {
        throw new Error("Você não tem permissão para conferir este caixa.");
      }

      // First opening of a unit (no previous closed shift, e.g. after test
      // shifts were removed) has no baseline: the count itself is the baseline.
      const { count: closedShifts, error: closedError } = await context.supabase
        .from("shifts")
        .select("id", { count: "exact", head: true })
        .eq("unit_id", data.unitId)
        .eq("status", "closed")
        .not("closing_total", "is", null);
      if (closedError) throw closedError;
      if (!closedShifts) {
        await recordCountAttempt({
          unitId: data.unitId,
          shiftId: null,
          countType: "opening",
          countedBy: context.userId,
          quantities,
          expected: null,
          matched: true,
        });
        return { matches: true };
      }

      unitId = data.unitId;
      expected = await expectedOpeningTotal(context.supabase, data.unitId);
    } else if (data.mode === "closing") {
      const centralCheck = await context.supabase.rpc("check_shift_cash_count", {
        _shift_id: data.shiftId,
        _quantities: data.quantities,
      });
      if (!centralCheck.error) {
        const matches = Boolean(centralCheck.data);
        await recordCountAttempt({
          shiftId: data.shiftId,
          countType: "closing",
          countedBy: context.userId,
          quantities,
          matched: matches,
        });
        return { matches };
      }
      if (!isMissingRpc(centralCheck.error)) throw centralCheck.error;

      // Compatibility fallback while the centralized database check is being
      // published. It mirrors shift_expected_cash exactly.
      const [
        { data: shift, error: shiftError },
        { data: transactions, error: txError },
        { data: shiftWithdrawals, error: wdError },
      ] = await Promise.all([
        context.supabase
          .from("shifts")
          .select("status, unit_id, actual_opening_total")
          .eq("id", data.shiftId)
          .maybeSingle(),
        context.supabase
          .from("transactions")
          .select(
            "transaction_type, payment_method, category, amount, reverses_transaction_id, reversed_at",
          )
          .eq("shift_id", data.shiftId),
        context.supabase
          .from("partner_withdrawals")
          .select("amount, status, source")
          .eq("shift_id", data.shiftId),
      ]);
      if (shiftError) throw shiftError;
      if (txError) throw txError;
      if (wdError) throw wdError;
      if (!shift || shift.status !== "open") {
        throw new Error("Este turno não está disponível para conferência.");
      }
      const { data: profile, error: profileError } = await context.supabase
        .from("profiles")
        .select("unit_id, status")
        .eq("id", context.userId)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile?.status !== "approved" || profile.unit_id !== shift.unit_id) {
        throw new Error("Você não tem permissão para conferir este caixa.");
      }
      unitId = shift.unit_id;
      shiftId = data.shiftId;
      expected = computeExpectedClosing(
        shift.actual_opening_total,
        transactions ?? [],
        shiftWithdrawals ?? [],
      );
    } else {
      const { data: pending, error } = await context.supabase
        .from("shifts")
        .select("status, closing_total, unit_id")
        .eq("id", data.pendingShiftId)
        .maybeSingle();
      if (error) throw error;
      if (!pending || pending.status !== "pending_handover") {
        throw new Error("Este repasse não está mais disponível para conferência.");
      }
      const { data: profile, error: profileError } = await context.supabase
        .from("profiles")
        .select("unit_id, status")
        .eq("id", context.userId)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile?.status !== "approved" || profile.unit_id !== pending.unit_id) {
        throw new Error("Você não tem permissão para receber este caixa.");
      }
      unitId = pending.unit_id;
      shiftId = data.pendingShiftId;
      expected = Number(pending.closing_total ?? 0);
    }

    const matches = countMatchesExpected(quantities, expected);
    await recordCountAttempt({
      unitId,
      shiftId,
      countType: data.mode,
      countedBy: context.userId,
      quantities,
      expected,
      matched: matches,
    });
    return { matches };
  });

/** Compatibility path used only while the authoritative open_shift RPC is absent. */
export const openShiftOnServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => openShiftSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: profile, error: profileError }, { data: roles, error: rolesError }] =
      await Promise.all([
        supabaseAdmin
          .from("profiles")
          .select("status, unit_id")
          .eq("id", context.userId)
          .maybeSingle(),
        supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId),
      ]);
    if (profileError) throw profileError;
    if (rolesError) throw rolesError;
    if (profile?.status !== "approved") throw new Error("Cadastro não aprovado.");

    const roleSet = new Set((roles ?? []).map((row) => row.role));
    const isAuditor = roleSet.has("auditor");
    if (!isAuditor && !roleSet.has("atendente") && !roleSet.has("supervisor")) {
      throw new Error("Você não tem permissão para abrir o caixa.");
    }
    if (!isAuditor && profile.unit_id !== data.unitId) {
      throw new Error("Você não tem permissão nesta unidade.");
    }

    const { data: active, error: activeError } = await supabaseAdmin
      .from("shifts")
      .select("id, status")
      .eq("unit_id", data.unitId)
      .in("status", ["open", "pending_handover"])
      .limit(1);
    if (activeError) throw activeError;
    if (active?.some((shift) => shift.status === "open")) {
      throw new Error("Já existe um caixa aberto nesta unidade.");
    }
    if (active?.some((shift) => shift.status === "pending_handover")) {
      throw new Error("Há um turno aguardando repasse. Receba o turno pendente.");
    }

    const expected = await expectedOpeningTotal(supabaseAdmin, data.unitId);

    const total = calculateTotal(data.quantities as CashQuantities);
    const { data: shift, error: shiftError } = await supabaseAdmin
      .from("shifts")
      .insert({
        unit_id: data.unitId,
        opened_by: context.userId,
        expected_opening_total: expected,
        actual_opening_total: total,
        status: "open",
      })
      .select("id")
      .single();
    if (shiftError) {
      if (shiftError.code === "23505") throw new Error("Outro usuário já abriu o caixa.");
      throw shiftError;
    }

    const { error: countError } = await supabaseAdmin.from("cash_counts").insert({
      shift_id: shift.id,
      count_type: "opening",
      counted_by: context.userId,
      ...data.quantities,
      total_calculated: total,
      notes: data.notes || null,
    });
    if (countError) {
      await supabaseAdmin.from("shifts").delete().eq("id", shift.id);
      throw countError;
    }

    return { shiftId: shift.id, total, mode: "compatibility" as const };
  });

/** O repasse ainda será contado às cegas: valor e sentido da diferença não saem do servidor. */
function closedResult(difference: number) {
  return { investigate: deservesInvestigation(difference) };
}

/**
 * Closes through the authoritative RPC when available. While a connected
 * Lovable database still exposes the legacy signature, values are recomputed
 * on the authenticated server before calling that compatibility overload.
 */
export const closeShiftOnServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => closeShiftSchema.parse(data))
  .handler(async ({ context, data }) => {
    const current = await context.supabase.rpc("close_shift", {
      _shift_id: data.shiftId,
      _quantities: data.quantities,
      ...(data.notes ? { _notes: data.notes } : {}),
    });
    if (!current.error) {
      const result = (current.data ?? {}) as { difference?: number };
      return closedResult(Number(result.difference ?? 0));
    }
    if (!isMissingRpc(current.error)) throw current.error;

    const [{ data: shift, error: shiftError }, { data: transactions, error: txError }] =
      await Promise.all([
        context.supabase
          .from("shifts")
          .select("id, status, actual_opening_total")
          .eq("id", data.shiftId)
          .maybeSingle(),
        context.supabase
          .from("transactions")
          .select(
            "transaction_type, payment_method, category, amount, reverses_transaction_id, reversed_at",
          )
          .eq("shift_id", data.shiftId),
      ]);
    if (shiftError) throw shiftError;
    if (txError) throw txError;
    if (!shift || shift.status !== "open")
      throw new Error("Este turno já foi fechado. Atualize a tela.");

    const total = calculateTotal(data.quantities as CashQuantities);
    const expected = computeExpectedClosing(shift.actual_opening_total, transactions ?? []);

    const legacyClient = context.supabase as unknown as {
      rpc: (name: "close_shift", args: Record<string, unknown>) => RpcResult;
    };
    const legacy = await legacyClient.rpc("close_shift", {
      _shift_id: data.shiftId,
      _quantities: data.quantities,
      _total: total,
      _expected_closing: expected,
      ...(data.notes ? { _notes: data.notes } : {}),
    });
    if (legacy.error) throw legacy.error;

    return closedResult(total - expected);
  });

/** Compatibility dispatcher for current and legacy receive_handover RPCs. */
export const receiveHandoverOnServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => receiveHandoverSchema.parse(data))
  .handler(async ({ context, data }) => {
    const receive = () =>
      context.supabase.rpc("receive_handover", {
        _pending_shift_id: data.pendingShiftId,
        _quantities: data.quantities,
        ...(data.notes ? { _notes: data.notes } : {}),
      });
    let current: Awaited<ReturnType<typeof receive>>;
    if (data.movements.length > 0) {
      current = await movementsClient(context.supabase).rpc("receive_handover_with_movements", {
        _pending_shift_id: data.pendingShiftId,
        _quantities: data.quantities,
        _notes: data.notes,
        _movements: data.movements,
      });
      // Sem a migração o repasse não pode travar; os movimentos seguem na observação.
      if (isMissingRpc(current.error)) current = await receive();
    } else {
      current = await receive();
    }
    if (!current.error) {
      const result = (current.data ?? {}) as {
        shift_id?: string;
        matches?: boolean;
        expected?: number;
        total?: number;
      };
      return {
        shiftId: result.shift_id,
        total: Number(result.total ?? calculateTotal(data.quantities as CashQuantities)),
        expected: Number(result.expected ?? 0),
        matches: Boolean(result.matches),
        mode: "current" as const,
      };
    }
    if (!isMissingRpc(current.error)) throw current.error;

    const { data: pending, error: pendingError } = await context.supabase
      .from("shifts")
      .select("id, status, closing_total")
      .eq("id", data.pendingShiftId)
      .maybeSingle();
    if (pendingError) throw pendingError;
    if (!pending || pending.status !== "pending_handover") {
      throw new Error("Este repasse já foi recebido. Atualize a tela.");
    }

    const total = calculateTotal(data.quantities as CashQuantities);
    const expected = Number(pending.closing_total ?? 0);
    const legacyClient = context.supabase as unknown as {
      rpc: (name: "receive_handover", args: Record<string, unknown>) => RpcResult;
    };
    const legacy = await legacyClient.rpc("receive_handover", {
      _pending_shift_id: data.pendingShiftId,
      _quantities: data.quantities,
      _total: total,
      ...(data.notes ? { _notes: data.notes } : {}),
    });
    if (legacy.error) throw legacy.error;
    const result = (legacy.data ?? {}) as {
      shift_id?: string;
      matches?: boolean;
      expected?: number;
    };

    return {
      shiftId: result.shift_id,
      total,
      expected: Number(result.expected ?? expected),
      matches: result.matches ?? Math.abs(expected - total) <= COUNT_TOLERANCE + 1e-9,
      mode: "legacy" as const,
    };
  });
