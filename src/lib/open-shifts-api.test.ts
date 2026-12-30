import { describe, expect, test } from "bun:test";
import { handleOpenShifts, type OpenShiftRow } from "./open-shifts-api";

const KEY = "k".repeat(40);
const request = (key?: string) =>
  new Request("https://caixa.test/api/public/turnos-abertos", {
    headers: key === undefined ? {} : { "x-api-key": key },
  });
const row = {
  id: "s1",
  unit_id: "u1",
  opened_at: "2026-12-30T12:00:00Z",
  units: { name: "Parque 10" },
  // Se a consulta um dia trouxer valores, eles não podem sair na resposta.
  expected_closing_total: 500,
  actual_opening_total: 300,
  opened_by: "alguem",
} as OpenShiftRow;

describe("handleOpenShifts", () => {
  test("sem chave no servidor, ou com chave curta, não consulta nada", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return [row];
    };
    expect((await handleOpenShifts(request(""), undefined, load)).status).toBe(503);
    expect((await handleOpenShifts(request("curta"), "curta", load)).status).toBe(503);
    expect(calls).toBe(0);
  });

  test("recusa chave ausente ou errada sem consultar", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return [row];
    };
    for (const key of [undefined, "", KEY + "x", KEY.slice(1)]) {
      expect((await handleOpenShifts(request(key), KEY, load)).status).toBe(401);
    }
    expect(calls).toBe(0);
  });

  test("devolve só turno, unidade e abertura: nenhum valor nem quem abriu", async () => {
    const response = await handleOpenShifts(request(KEY), KEY, async () => [row]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      turnos: [
        {
          id: "s1",
          unidade_id: "u1",
          unidade: "Parque 10",
          aberto_em: "2026-12-30T12:00:00Z",
        },
      ],
    });
  });

  test("falha do banco vira erro genérico", async () => {
    const response = await handleOpenShifts(request(KEY), KEY, async () => {
      throw new Error("detalhe interno");
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ erro: "falha ao consultar os turnos" });
  });
});
