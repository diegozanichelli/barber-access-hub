import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveCaller } from "../caller";

export default defineTool({
  name: "list_shifts",
  title: "Listar turnos",
  description:
    "Lista turnos de caixa (abertos ou fechados), do mais recente ao mais antigo, com unidade e horários. Os totais contado e esperado só aparecem para o auditor, e apenas em turnos já fechados.",
  inputSchema: {
    unit_id: z.string().uuid().optional().describe("Filtra por unidade (id de list_units)."),
    status: z.enum(["open", "closed"]).optional().describe("Filtra por turno aberto ou fechado."),
    limit: z.number().int().min(1).max(200).optional().describe("Máximo de turnos (padrão 50)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ unit_id, status, limit }, ctx) => {
    const { supabase, role } = await resolveCaller(ctx);
    let query = supabase
      .from("shifts")
      .select(
        "id, unit_id, status, opened_at, closed_at, actual_opening_total, closing_total, expected_closing_total, units(name)",
      )
      .order("opened_at", { ascending: false })
      .limit(limit ?? 50);
    if (unit_id) query = query.eq("unit_id", unit_id);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw new ToolError("Não foi possível listar os turnos.");
    // Contagem cega: nenhum total enquanto o turno não estiver fechado, e só o auditor vê.
    const shifts = (data ?? []).map((shift) => {
      const totals = role === "auditor" && shift.status === "closed";
      return {
        id: shift.id,
        unit_id: shift.unit_id,
        unit_name: shift.units?.name ?? null,
        status: shift.status,
        opened_at: shift.opened_at,
        closed_at: shift.closed_at,
        opening_total: totals ? shift.actual_opening_total : null,
        counted_closing_total: totals ? shift.closing_total : null,
        expected_closing_total: totals ? shift.expected_closing_total : null,
      };
    });
    return {
      content: [{ type: "text", text: JSON.stringify(shifts) }],
      structuredContent: { shifts },
    };
  },
});
