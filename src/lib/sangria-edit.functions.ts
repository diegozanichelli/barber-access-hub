import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSangriaEditable, sangriaEditSchema } from "./sangria-edit";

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

/** Conferências e gravação ficam no banco, numa transação só: ver relaunch_safe_drop (0008). */
export const relaunchSangria = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => sangriaEditSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("relaunch_safe_drop", {
      _transaction_id: data.transactionId,
      _amount: data.amount,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
