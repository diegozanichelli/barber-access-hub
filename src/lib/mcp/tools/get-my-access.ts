import { defineTool } from "@lovable.dev/mcp-js";
import { resolveCaller } from "../caller";

export default defineTool({
  name: "get_my_access",
  title: "Meu acesso",
  description:
    "Mostra quem está conectado: nome, papel (atendente, supervisor, sócio ou auditor) e unidade vinculada.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const caller = await resolveCaller(ctx);
    const access = { name: caller.fullName, role: caller.role, unit_id: caller.unitId };
    return {
      content: [{ type: "text", text: JSON.stringify(access) }],
      structuredContent: { access },
    };
  },
});
