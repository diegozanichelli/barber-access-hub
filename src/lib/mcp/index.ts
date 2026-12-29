import { auth, defineMcp } from "@lovable.dev/mcp-js";
import getMyAccessTool from "./tools/get-my-access";
import listShiftsTool from "./tools/list-shifts";
import listTransactionsTool from "./tools/list-transactions";
import listUnitsTool from "./tools/list-units";

// O Vite embute a referência estável; a SUPABASE_URL publicada pode ser um proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "caixa-roots-tree",
  title: "Caixa Roots Tree",
  version: "0.1.0",
  instructions:
    "Consulta somente leitura do caixa do Grupo Roots, com as permissões do usuário conectado. Comece por `get_my_access`; use `list_units` e `list_shifts` para achar ids e `list_transactions` para os lançamentos. Datas são dias no horário de Manaus (UTC-4). Lançamentos estornados e os próprios estornos se anulam.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [getMyAccessTool, listUnitsTool, listShiftsTool, listTransactionsTool],
});
