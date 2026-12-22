import { describe, expect, test } from "bun:test";
import { closingPendencies } from "./closing-checklist";

const base = { photo_url: null, pix_status: null, category: "Serviços" };

describe("closingPendencies", () => {
  test("turno sem pendências devolve lista vazia", () => {
    expect(
      closingPendencies(
        [
          { ...base, transaction_type: "income", payment_method: "Dinheiro" },
          { ...base, transaction_type: "income", payment_method: "Débito" },
          {
            ...base,
            transaction_type: "income",
            payment_method: "Pix",
            photo_url: "a.jpg",
            pix_status: "paid",
          },
          { ...base, transaction_type: "expense", payment_method: "Dinheiro", category: "Troco" },
        ],
        [{ status: "approved" }],
      ),
    ).toEqual([]);
  });

  test("avisa de Pix e despesa sem foto do comprovante", () => {
    const result = closingPendencies([
      { ...base, transaction_type: "income", payment_method: "Pix" },
      { ...base, transaction_type: "expense", payment_method: null, category: "Despesa" },
    ]);
    expect(result).toEqual([
      { key: "missing_receipt", count: 2, label: "2 lançamentos sem foto do comprovante" },
    ]);
  });

  test("avisa de Pix aguardando aprovação do gestor", () => {
    const result = closingPendencies([
      {
        ...base,
        transaction_type: "income",
        payment_method: "Pix",
        photo_url: "a.jpg",
        pix_status: "pending",
      },
    ]);
    expect(result.map((p) => p.key)).toEqual(["pix_pending"]);
  });

  test("avisa de retirada de sócio não concluída", () => {
    const result = closingPendencies([], [{ status: "pending" }, { status: "disputed" }]);
    expect(result.map((p) => [p.key, p.count])).toEqual([
      ["withdrawal_pending", 1],
      ["withdrawal_disputed", 1],
    ]);
  });

  test("ignora lançamentos estornados", () => {
    expect(
      closingPendencies([
        { ...base, transaction_type: "income", payment_method: "Pix", reversed_at: "2026-12-10" },
        {
          ...base,
          transaction_type: "expense",
          payment_method: "Pix",
          reverses_transaction_id: "x",
        },
      ]),
    ).toEqual([]);
  });
});
