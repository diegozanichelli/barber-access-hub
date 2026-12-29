import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { resolveCaller } from "../caller";

export default defineTool({
  name: "list_units",
  title: "Listar unidades",
  description: "Lista as unidades (barbearias) da rede que o usuário conectado pode ver.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const { supabase } = await resolveCaller(ctx);
    const { data, error } = await supabase
      .from("units")
      .select("id, name")
      .order("name")
      .limit(200);
    if (error) throw new ToolError("Não foi possível listar as unidades.");
    const units = (data ?? []).map((unit) => ({ id: unit.id, name: unit.name }));
    return {
      content: [{ type: "text", text: JSON.stringify(units) }],
      structuredContent: { units },
    };
  },
});
