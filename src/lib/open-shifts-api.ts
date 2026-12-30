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

/** Chave curta é tratada como não configurada, para não aceitar valor de teste. */
const MIN_KEY_LENGTH = 32;

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/** Compara resumos de tamanho fixo, sem parar na primeira diferença. */
async function sameKey(received: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(received), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function handleOpenShifts(
  request: Request,
  expectedKey: string | undefined,
  load: () => Promise<OpenShiftRow[]>,
): Promise<Response> {
  if (!expectedKey || expectedKey.length < MIN_KEY_LENGTH) {
    return json({ erro: "integração não configurada" }, 503);
  }
  if (!(await sameKey(request.headers.get("x-api-key") ?? "", expectedKey))) {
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
