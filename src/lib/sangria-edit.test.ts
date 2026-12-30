import { describe, expect, test } from "bun:test";
import { assertSangriaEditable, sangriaEditSchema } from "./sangria-edit";

const active = {
  category: "Sangria",
  transaction_type: "expense",
  reversed_at: null,
  reverses_transaction_id: null,
};
function errorMessage(run: () => void) {
  try {
    run();
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : "erro";
  }
}
describe("edição de sangria", () => {
  test("somente master pode editar", () => {
    expect(errorMessage(() => assertSangriaEditable(false, active))).toBe(
      "Somente o login master pode editar uma sangria.",
    );
    expect(errorMessage(() => assertSangriaEditable(true, active))).toBe("");
  });
  test("preserva sangria estornada e linha de estorno", () => {
    expect(
      errorMessage(() => assertSangriaEditable(true, { ...active, reversed_at: "2026-12-24" })),
    ).toBe("Esta sangria foi estornada. O histórico não pode ser editado.");
    expect(
      errorMessage(() =>
        assertSangriaEditable(true, { ...active, reverses_transaction_id: "original" }),
      ),
    ).toBe("Esta sangria foi estornada. O histórico não pode ser editado.");
  });
  test("aceita R$ 990,00 com motivo e rejeita valor inválido", () => {
    const input = {
      transactionId: "a7765fcc-1f6e-48e3-b471-2ce34901bbd2",
      amount: 990,
      reason: "Sangria correta",
    };
    expect(sangriaEditSchema.parse(input).amount).toBe(990);
    expect(sangriaEditSchema.safeParse({ ...input, amount: 0 }).success).toBe(false);
    expect(sangriaEditSchema.safeParse({ ...input, amount: 990.001 }).success).toBe(false);
  });
});
