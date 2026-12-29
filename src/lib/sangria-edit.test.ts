import { describe, expect, test } from "bun:test";
import {
  assertSangriaEditable,
  assertSangriaRelaunchable,
  sangriaEditSchema,
  sangriaRelaunchDescription,
} from "./sangria-edit";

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
  test("relançar: só master, só sangria já estornada, uma única vez", () => {
    const reversed = { ...active, reversed_at: "2026-12-24" };
    expect(errorMessage(() => assertSangriaRelaunchable(true, reversed, false))).toBe("");
    expect(errorMessage(() => assertSangriaRelaunchable(false, reversed, false))).toBe(
      "Somente o login master pode relançar uma sangria.",
    );
    expect(errorMessage(() => assertSangriaRelaunchable(true, active, false))).toBe(
      "Esta sangria não foi estornada. Use Editar sangria para corrigir o valor.",
    );
    expect(
      errorMessage(() =>
        assertSangriaRelaunchable(true, { ...active, reverses_transaction_id: "original" }, false),
      ),
    ).toBe("Sangria não encontrada.");
    expect(errorMessage(() => assertSangriaRelaunchable(true, reversed, true))).toBe(
      "Esta sangria já foi relançada com o valor correto.",
    );
  });
  test("relançamento guarda a referência da sangria original e o motivo", () => {
    expect(
      sangriaRelaunchDescription("a7765fcc-1f6e-48e3-b471-2ce34901bbd2", " sangria foi de 990,00 "),
    ).toBe("Correção do master (ref. a7765fcc): sangria foi de 990,00");
  });
});
