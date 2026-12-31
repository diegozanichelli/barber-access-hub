/**
 * Consulta feita pelo Rotinas Roots para lembrar a equipe de fechar o caixa.
 * Só diz qual turno está aberto, onde e desde quando. Nunca inclui valores,
 * nome de quem abriu nem diferença: a mensagem vai para o operador e a
 * contagem é cega.
 */
export type OpenShift = {
  id: string;
  unidade_id: string;
  unidade: string;
  aberto_em: string;
};

export type OpenShiftRow = {
  id: string;
  unit_id: string;
  opened_at: string;
  units: { name: string } | null;
};

/**
 * SHA-256 da chave que o Rotinas Roots apresenta. A chave em si é aleatória
 * (256 bits), nasce e fica no cofre do banco do Rotinas; daqui não dá para
 * descobri-la. Trocar a chave lá exige trocar este valor e publicar.
 */
export const ROTINAS_KEY_SHA256 =
  "c6580ace32ea2a97dc19faba4283499a8c84d609b8097c9b086e56d8d3ed2bde";

async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function handleOpenShifts(
  request: Request,
  load: () => Promise<OpenShiftRow[]>,
  keySha256: string = ROTINAS_KEY_SHA256,
): Promise<Response> {
  if ((await sha256Hex(request.headers.get("x-api-key") ?? "")) !== keySha256) {
    return json({ erro: "não autorizado" }, 401);
  }
  try {
    const turnos: OpenShift[] = (await load()).map((row) => ({
      id: row.id,
      unidade_id: row.unit_id,
      unidade: row.units?.name ?? "",
      aberto_em: row.opened_at,
    }));
    return json({ turnos });
  } catch (error) {
    console.error("turnos-abertos", error);
    return json({ erro: "falha ao consultar os turnos" }, 500);
  }
}
