import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { splitExpenseDescription } from "@/lib/expense-categories";
import { resolveCaller } from "../caller";

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use o formato AAAA-MM-DD.");

export default defineTool({
  name: "list_transactions",
  title: "Listar lançamentos",
  description:
    "Lista lançamentos do caixa (vendas, despesas, sangrias, trocos e estornos), do mais recente ao mais antigo. As datas são dias no horário de Manaus. Só o auditor recebe lançamentos de turnos ainda abertos; os demais papéis veem apenas turnos fechados.",
  inputSchema: {
    shift_id: z.string().uuid().optional().describe("Filtra por turno (id de list_shifts)."),
    unit_id: z.string().uuid().optional().describe("Filtra por unidade (id de list_units)."),
    from: DAY.optional().describe("Primeiro dia, AAAA-MM-DD (horário de Manaus)."),
    to: DAY.optional().describe("Último dia, AAAA-MM-DD (horário de Manaus)."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(200)
      .optional()
      .describe("Máximo de lançamentos (padrão 100)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ shift_id, unit_id, from, to, limit }, ctx) => {
    const { supabase, role } = await resolveCaller(ctx);
    let query = supabase
      .from("transactions")
      .select(
        "id, unit_id, shift_id, created_at, transaction_type, category, payment_method, amount, client_name, description, pix_status, reversed_at, reverses_transaction_id, shifts!inner(status), units(name)",
      )
      .order("created_at", { ascending: false })
      .limit(limit ?? 100);
    // Contagem cega: somar os lançamentos de um turno aberto revelaria o total esperado.
    if (role !== "auditor") query = query.eq("shifts.status", "closed");
    if (shift_id) query = query.eq("shift_id", shift_id);
    if (unit_id) query = query.eq("unit_id", unit_id);
    // Manaus é UTC-4 o ano todo.
    if (from) query = query.gte("created_at", `${from}T00:00:00-04:00`);
    if (to) query = query.lte("created_at", `${to}T23:59:59.999-04:00`);
    const { data, error } = await query;
    if (error) throw new ToolError("Não foi possível listar os lançamentos.");
    const transactions = (data ?? []).map((row) => {
      const expense = row.category === "Despesa" ? splitExpenseDescription(row.description) : null;
      return {
        id: row.id,
        unit_id: row.unit_id,
        unit_name: row.units?.name ?? null,
        shift_id: row.shift_id,
        shift_status: row.shifts.status,
        created_at: row.created_at,
        type: row.transaction_type,
        category: row.category,
        expense_category: expense?.category ?? null,
        payment_method: row.payment_method,
        amount: row.amount,
        client_name: row.client_name,
        description: expense ? expense.text : row.description,
        pix_status: row.pix_status,
        reversed: row.reversed_at !== null,
        is_reversal: row.reverses_transaction_id !== null,
      };
    });
    return {
      content: [{ type: "text", text: JSON.stringify(transactions) }],
      structuredContent: { transactions },
    };
  },
});
