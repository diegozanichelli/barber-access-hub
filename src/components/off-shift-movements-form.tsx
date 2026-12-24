import { Plus, Trash2 } from "lucide-react";
import { ReceiptUpload } from "@/components/receipt-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EXPENSE_CATEGORIES } from "@/lib/expense-categories";
import { INCOME_CATEGORIES } from "@/lib/income-categories";
import { MAX_MOVEMENTS, movementSchema, type OffShiftMovement } from "@/lib/off-shift-movements";
import { parseAmount } from "@/lib/transactions";

export type MovementDraft = {
  id: string;
  type: "income" | "expense";
  category: string;
  amount: string;
  description: string;
  day: string;
  file: File | null;
};

export type MovementWithFile = { movement: OffShiftMovement; file: File | null };

/** Dias em que o caixa esteve fechado. */
export type ClosedPeriod = { from: string; to: string };

/** Devolve os movimentos prontos ou a primeira mensagem de erro. */
export function readMovementDrafts(
  drafts: MovementDraft[],
  period: ClosedPeriod,
): { ok: true; movements: MovementWithFile[] } | { ok: false; error: string } {
  const movements: MovementWithFile[] = [];
  for (const [index, draft] of drafts.entries()) {
    const parsed = movementSchema.safeParse({
      transaction_type: draft.type,
      category: draft.category,
      amount: parseAmount(draft.amount) || 0,
      description: draft.description,
      occurred_on: draft.day,
      photo_url: null,
    });
    const prefix = drafts.length > 1 ? `Movimento ${index + 1}: ` : "";
    if (!parsed.success) {
      return { ok: false, error: prefix + (parsed.error.issues[0]?.message ?? "Confira os dados") };
    }
    if (draft.day < period.from || draft.day > period.to) {
      return { ok: false, error: `${prefix}O dia deve ficar entre o fechamento e hoje` };
    }
    movements.push({ movement: parsed.data, file: draft.file });
  }
  return { ok: true, movements };
}

type Props = {
  drafts: MovementDraft[];
  onChange: (drafts: MovementDraft[]) => void;
  period: ClosedPeriod;
};

export function OffShiftMovementsForm({ drafts, onChange, period }: Props) {
  const patch = (id: string, change: Partial<MovementDraft>) =>
    onChange(drafts.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const add = (type: MovementDraft["type"]) =>
    onChange([
      ...drafts,
      {
        id: crypto.randomUUID(),
        type,
        category: "",
        amount: "",
        description: "",
        // Com mais de um dia possível, quem informa escolhe: o mês do DRE depende disso.
        day: period.from === period.to ? period.to : "",
        file: null,
      },
    ]);

  return (
    <div className="space-y-3 rounded-lg border border-border/60 p-3">
      <div>
        <p className="text-sm font-semibold">Entrou ou saiu dinheiro com o caixa fechado?</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Informe só o que foi em dinheiro e você sabe que aconteceu. A Auditoria confere e aprova.
          Não registre de novo no caixa de hoje.
        </p>
      </div>

      {drafts.map((d) => {
        const income = d.type === "income";
        return (
          <fieldset key={d.id} className="space-y-3 rounded-lg bg-muted/40 p-3">
            <div className="flex items-center justify-between">
              <legend className="contents text-sm font-semibold">
                {income ? "Venda recebida" : "Despesa paga"}
              </legend>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={income ? "Remover venda" : "Remover despesa"}
                onClick={() => onChange(drafts.filter((other) => other.id !== d.id))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor={`mov-amount-${d.id}`}>Valor (R$)</Label>
                <Input
                  id={`mov-amount-${d.id}`}
                  inputMode="decimal"
                  placeholder="0,00"
                  value={d.amount}
                  onChange={(e) => patch(d.id, { amount: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`mov-day-${d.id}`}>Dia</Label>
                <Input
                  id={`mov-day-${d.id}`}
                  type="date"
                  min={period.from}
                  max={period.to}
                  value={d.day}
                  onChange={(e) => patch(d.id, { day: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`mov-category-${d.id}`}>Categoria</Label>
              <Select value={d.category} onValueChange={(category) => patch(d.id, { category })}>
                <SelectTrigger id={`mov-category-${d.id}`}>
                  <SelectValue placeholder="Escolha" />
                </SelectTrigger>
                <SelectContent>
                  {(income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`mov-description-${d.id}`}>
                {income ? "O que foi vendido e quem recebeu" : "O que foi pago e quem pagou"}
              </Label>
              <Input
                id={`mov-description-${d.id}`}
                maxLength={200}
                value={d.description}
                onChange={(e) => patch(d.id, { description: e.target.value })}
              />
            </div>
            {income ? null : (
              <ReceiptUpload
                file={d.file}
                onChange={(file) => patch(d.id, { file })}
                required={false}
              />
            )}
          </fieldset>
        );
      })}

      {drafts.length < MAX_MOVEMENTS ? (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => add("income")}>
            <Plus className="size-4" /> Venda
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => add("expense")}>
            <Plus className="size-4" /> Despesa
          </Button>
        </div>
      ) : null}
    </div>
  );
}
