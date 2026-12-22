import { describe, expect, test } from "bun:test";
import { csvToMatrix, parseCardStatement, reconcileCards } from "./card-reconciliation";

describe("extrato da maquininha", () => {
  test("lê CSV com ponto e vírgula, valores em real e ignora canceladas e Pix", () => {
    const csv = [
      "Relatório de vendas;;;;",
      "Data da venda;Produto;Bandeira;Valor bruto;Valor líquido;Status",
      '01/12/2026 10:15;Débito;Visa;"R$ 1.239,90";1.220,00;Aprovada',
      "01/12/2026 11:00;Crédito parcelado 2x;Master;89,90;85,00;Aprovada",
      "01/12/2026 11:30;Crédito;Elo;50,00;48,00;Cancelada",
      "01/12/2026 12:00;Pix;;30,00;30,00;Aprovada",
      "02/12/2026 09:00;Crédito;Visa;45,00;43,00;Aprovada",
    ].join("\n");
    const parsed = parseCardStatement(csvToMatrix(csv));
    expect(parsed.sales).toEqual([
      { date: "2026-12-01", method: "Débito", amount: 1239.9 },
      { date: "2026-12-01", method: "Crédito", amount: 89.9 },
      { date: "2026-12-02", method: "Crédito", amount: 45 },
    ]);
    expect(parsed.pixRows).toBe(1);
    expect(parsed.ignoredRows).toBe(1);
  });

  test("lê planilha com valores numéricos, datas e separador vírgula", () => {
    const parsed = parseCardStatement([
      ["Data da transação", "Data de pagamento", "Tipo de pagamento", "Valor da venda", "Taxa"],
      [
        new Date("2026-12-03T00:00:00Z"),
        new Date("2026-12-04T00:00:00Z"),
        "Cartão de Débito",
        35.5,
        0.5,
      ],
    ]);
    expect(parsed.sales).toEqual([{ date: "2026-12-03", method: "Débito", amount: 35.5 }]);
    expect(csvToMatrix('a,b\n"1,5",2')).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
  });

  test("recusa arquivo sem colunas de data e valor", () => {
    let message = "";
    try {
      parseCardStatement([
        ["Nome", "Telefone"],
        ["Ana", "9999"],
      ]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message.includes("não encontrei")).toBe(true);
  });
});

describe("conferência maquininha × caixa", () => {
  test("aponta por dia e tipo o que bate, o que falta e o que sobra no caixa", () => {
    const rows = reconcileCards(
      [
        { date: "2026-12-01", method: "Débito", amount: 100 },
        { date: "2026-12-01", method: "Débito", amount: 50.1 },
        { date: "2026-12-01", method: "Crédito", amount: 200 },
      ],
      [
        { date: "2026-12-01", method: "Débito", amount: 150.1 },
        { date: "2026-12-01", method: "Crédito", amount: 160 },
        { date: "2026-12-02", method: "Crédito", amount: 45 },
      ],
    );
    expect(rows.map((r) => [r.date, r.method, r.status, r.difference])).toEqual([
      ["2026-12-01", "Crédito", "missing_in_cash", -40],
      ["2026-12-01", "Débito", "matched", 0],
      ["2026-12-02", "Crédito", "extra_in_cash", 45],
    ]);
  });
});
