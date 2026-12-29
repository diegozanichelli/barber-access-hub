import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";

const ROLES = ["atendente", "supervisor", "socio", "auditor"] as const;
export type CallerRole = (typeof ROLES)[number];

/**
 * Quem está chamando, lido do token verificado (nunca de um argumento).
 * Só cadastros aprovados e com exatamente um papel usam as ferramentas.
 */
export async function resolveCaller(ctx: ToolContext) {
  const userId = ctx.getUserId();
  if (!ctx.isAuthenticated() || !userId) throw new ToolError("Não autenticado.");
  const supabase = supabaseForUser(ctx);
  const [profile, roles] = await Promise.all([
    supabase.from("profiles").select("full_name, status, unit_id").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profile.error || roles.error) throw new ToolError("Não foi possível verificar seu acesso.");
  if (profile.data?.status !== "approved") {
    throw new ToolError("Seu cadastro ainda não foi aprovado pelo administrador.");
  }
  const valid = (roles.data ?? [])
    .map((row) => row.role)
    .filter((role): role is CallerRole => (ROLES as readonly string[]).includes(role));
  const role = valid[0];
  if (valid.length !== 1 || !role) throw new ToolError("Seu cadastro não possui um papel válido.");
  return {
    supabase,
    userId,
    role,
    fullName: profile.data.full_name,
    unitId: profile.data.unit_id,
  };
}

export function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] };
}
