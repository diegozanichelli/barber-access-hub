import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  assertSangriaEditable,
  assertSangriaRelaunchable,
  sangriaEditSchema,
  sangriaRelaunchDescription,
  sangriaRelaunchRef,
} from "./sangria-edit";

export const editSangria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => sangriaEditSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: master, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "auditor",
    });
    if (roleError) throw roleError;
    if (!master) assertSangriaEditable(false, null);
    const { data: transaction, error } = await context.supabase
      .from("transactions")
      .select("category, transaction_type, reversed_at, reverses_transaction_id")
      .eq("id", data.transactionId)
      .maybeSingle();
    if (error) throw error;
    assertSangriaEditable(Boolean(master), transaction);
    const { data: requestId, error: requestError } = await context.supabase.rpc(
      "request_transaction_change",
      {
        _transaction_id: data.transactionId,
        _action: "edit",
        _reason: data.reason,
        _proposed_amount: data.amount,
      },
    );
    if (requestError) throw requestError;
    if (!requestId) throw new Error("Não foi possível registrar a correção.");
    const { error: approvalError } = await context.supabase.rpc(
      "decide_transaction_change_request",
      {
        _request_id: requestId,
        _approve: true,
      },
    );
    if (approvalError)
      throw new Error("A correção ficou pendente. Aprove em Pendências antes de tentar novamente.");
    return { ok: true };
  });

export const relaunchSangria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => sangriaEditSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: master, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "auditor",
    });
    if (roleError) throw roleError;
    if (!master) assertSangriaRelaunchable(false, null, false);
    const { data: original, error } = await context.supabase
      .from("transactions")
      .select(
        "id, shift_id, unit_id, category, transaction_type, photo_url, created_at, reversed_at, reverses_transaction_id",
      )
      .eq("id", data.transactionId)
      .maybeSingle();
    if (error) throw error;
    // O turno já está fechado, então a regra de inserção do operador não se aplica: só o master, já conferido acima.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: duplicateError } = await supabaseAdmin
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("shift_id", original?.shift_id ?? data.transactionId)
      .eq("category", "Sangria")
      .like("description", `%${sangriaRelaunchRef(data.transactionId)}%`);
    if (duplicateError) throw duplicateError;
    assertSangriaRelaunchable(Boolean(master), original, (count ?? 0) > 0);
    if (!original) throw new Error("Sangria não encontrada.");
    const { error: insertError } = await supabaseAdmin.from("transactions").insert({
      shift_id: original.shift_id,
      unit_id: original.unit_id,
      user_id: context.userId,
      transaction_type: "expense",
      category: "Sangria",
      amount: data.amount,
      description: sangriaRelaunchDescription(original.id, data.reason),
      photo_url: original.photo_url,
      // Um segundo depois da original, para a sangria ficar no dia e no turno em que aconteceu.
      created_at: new Date(new Date(original.created_at).getTime() + 1000).toISOString(),
    });
    if (insertError) throw insertError;
    return { ok: true };
  });
