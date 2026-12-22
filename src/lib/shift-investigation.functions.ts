import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import type { InvestigationResult } from "@/lib/shift-investigation";
import { runShiftInvestigation } from "@/lib/shift-investigation.server";
import {
  autoInvestigate,
  catchUpOne,
  saveManualInvestigation,
} from "@/lib/shift-investigation-store.server";

const schema = z.object({ shiftId: z.string().uuid() });

async function requireAuditor(supabase: SupabaseClient<Database>, userId: string) {
  const { data: isAuditor } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "auditor",
  });
  if (!isAuditor) throw new Error("Acesso restrito ao auditor.");
}

/** Investigação de um turno por IA. Só o Auditor pode pedir. */
export const investigateShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => schema.parse(data))
  .handler(async ({ context, data }): Promise<InvestigationResult> => {
    await requireAuditor(context.supabase, context.userId);
    const result = await runShiftInvestigation(context.supabase, data.shiftId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await saveManualInvestigation(supabaseAdmin, data.shiftId, context.userId, result);
    return result;
  });

/**
 * Disparo automático após fechar ou receber o caixa com divergência. Roda com
 * a credencial de serviço porque o operador não pode ler o relatório: por isso
 * nada do resultado é devolvido a ele.
 */
export const autoInvestigateShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => schema.parse(data))
  .handler(async ({ context, data }): Promise<{ received: true }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await autoInvestigate(supabaseAdmin, data.shiftId, context.userId);
    return { received: true };
  });

/** Gera, no máximo, um relatório pendente por chamada. Só o Auditor. */
export const catchUpInvestigations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ generated: boolean }> => {
    await requireAuditor(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return { generated: await catchUpOne(supabaseAdmin, context.userId) };
  });
