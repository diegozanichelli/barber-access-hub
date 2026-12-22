import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { InvestigationResult } from "@/lib/shift-investigation";
import { runShiftInvestigation } from "@/lib/shift-investigation.server";

const schema = z.object({ shiftId: z.string().uuid() });

/** Investigação de um turno por IA. Só o Auditor pode pedir. */
export const investigateShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => schema.parse(data))
  .handler(async ({ context, data }): Promise<InvestigationResult> => {
    const { data: isAuditor } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "auditor",
    });
    if (!isAuditor) throw new Error("Acesso restrito ao auditor.");
    return runShiftInvestigation(context.supabase, data.shiftId);
  });
