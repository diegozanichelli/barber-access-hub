import { expect, test } from "bun:test";
import {
  divergenceNote,
  manausDay,
  movementSchema,
  netEffect,
  unexplainedDifference,
} from "./off-shift-movements";

const sale = { transaction_type: "income", amount: 100 } as const;
const expense = { transaction_type: "expense", amount: "20" } as const;

test("entradas somam e saídas diminuem", () => {
  expect(netEffect([sale, expense])).toBe(80);
});

test("diz quanto da diferença segue sem explicação, tolerando centavos", () => {
  expect(unexplainedDifference(80, [sale, expense])).toBe(0);
  expect(unexplainedDifference(80.05, [sale, expense])).toBe(0);
  expect(unexplainedDifference(-150, [expense])).toBe(-130);
});

test("a categoria precisa combinar com o tipo", () => {
  const base = {
    amount: 80,
    description: "Corte do João",
    occurred_on: "2026-12-23",
    photo_url: null,
  };
  const ok = (transaction_type: string, category: string) =>
    movementSchema.safeParse({ ...base, transaction_type, category }).success;
  expect(ok("income", "Serviços")).toBe(true);
  expect(ok("income", "Outros")).toBe(false);
  expect(ok("expense", "Outros")).toBe(true);
  expect(ok("expense", "Serviços")).toBe(false);
});

test("a observação leva os movimentos e cabe no limite do banco", () => {
  const movement = {
    transaction_type: "income",
    category: "Serviços",
    amount: 80,
    description: "Corte do João",
  } as const;
  const note = divergenceNote({ attempts: 2, reason: "", movements: [movement], countNotes: "" });
  expect(note.includes("APÓS 2 TENTATIVA(S). Justificativa: Dinheiro movimentado")).toBe(true);
  expect(note.includes("(Serviços: Corte do João)")).toBe(true);
  const long = { ...movement, description: "x".repeat(200) };
  expect(
    divergenceNote({ attempts: 1, reason: "", movements: [long, long, long], countNotes: "" })
      .length,
  ).toBe(500);
});

test("o dia segue Manaus: 23h de lá ainda é o mesmo dia", () => {
  expect(manausDay("2026-12-24T03:00:00Z")).toBe("2026-12-23");
});
