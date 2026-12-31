import { describe, expect, test } from "bun:test";
import { handleOpenShifts, ROTINAS_KEY_SHA256, type OpenShiftRow } from "./open-shifts-api";

const KEY = "k".repeat(40);
// SHA-256 de KEY.
const KEY_SHA256 = "dc4c5d17d972b66638dd360cf701ca3d0d7ef3b06c5156cd4de5da931555d567";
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
  test("recusa chave ausente ou errada sem consultar", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return [row];
    };
    for (const key of [undefined, "", KEY + "x", KEY.slice(1), KEY_SHA256]) {
      expect((await handleOpenShifts(request(key), load, KEY_SHA256)).status).toBe(401);
    }
    expect(calls).toBe(0);
  });

  test("em produção, vale só a chave do cofre: nem o resumo dela nem outra chave passam", async () => {
    expect(/^[0-9a-f]{64}$/.test(ROTINAS_KEY_SHA256)).toBe(true);
    for (const key of [KEY, ROTINAS_KEY_SHA256]) {
      expect((await handleOpenShifts(request(key), async () => [row])).status).toBe(401);
    }
  });

  test("devolve só turno, unidade e abertura: nenhum valor nem quem abriu", async () => {
    const response = await handleOpenShifts(request(KEY), async () => [row], KEY_SHA256);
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
    const response = await handleOpenShifts(
      request(KEY),
      async () => {
        throw new Error("detalhe interno");
      },
      KEY_SHA256,
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ erro: "falha ao consultar os turnos" });
  });
});
