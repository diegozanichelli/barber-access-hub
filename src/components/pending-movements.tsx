import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2, Loader2, MoonStar, X } from "lucide-react";
import { toast } from "sonner";
import { ReceiptThumb } from "@/components/receipt-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuditorReferences } from "@/hooks/use-auditor-data";
import { usePendingMovements, type PendingMovement } from "@/hooks/use-pending-work";
import { supabase } from "@/integrations/supabase/client";
import { formatBRL } from "@/lib/cash";
import { friendlyError } from "@/lib/errors";
import { unexplainedDifference } from "@/lib/off-shift-movements";
import { movementsClient } from "@/lib/off-shift-movements-database";

const signed = (value: number) => `${value < 0 ? "−" : "+"}${formatBRL(Math.abs(value))}`;

/** Dinheiro movimentado com o caixa fechado, informado no repasse. */
export function PendingMovements() {
  const client = useQueryClient();
  const { data, isLoading, isError, error } = usePendingMovements();
  const { data: references } = useAuditorReferences();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const decision = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = await movementsClient(supabase).rpc("decide_off_shift_movement", {
        _movement_id: id,
        _approve: approve,
        ...(approve ? {} : { _note: note.trim() }),
      });
      if (error) throw error;
    },
    onSuccess: (_, { approve }) => {
      toast.success(approve ? "Movimento lançado em Vendas e no DRE" : "Movimento recusado");
      setRejecting(null);
      setNote("");
    },
    onError: (e: Error) => toast.error("Erro ao decidir", { description: friendlyError(e) }),
    // Aprovar cria um lançamento, que aparece em várias telas do Auditor.
    onSettled: () => client.invalidateQueries(),
  });

  const byShift = new Map<string, PendingMovement[]>();
  for (const m of data ?? []) byShift.set(m.shift_id, [...(byShift.get(m.shift_id) ?? []), m]);

  return (
    <section className="surface-panel p-5">
      <div className="flex items-center gap-2">
        <MoonStar className="size-5 text-primary" aria-hidden />
        <h2 className="text-lg">Dinheiro com o caixa fechado</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Vendas e despesas que a equipe informou ao receber o repasse. É a palavra de quem contou:
        confirme com quem atendeu antes de aprovar.
      </p>

      {isLoading ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
        </div>
      ) : isError ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {friendlyError(error)}
        </p>
      ) : byShift.size === 0 ? (
        <div className="mt-6 flex items-center gap-2 rounded-lg border border-dashed border-border/60 p-4 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-primary" aria-hidden />
          Nenhum movimento aguardando.
        </div>
      ) : (
        <ul className="mt-4 space-y-4">
          {[...byShift.values()].map((movements) => {
            const { shift_id, unit_id, reported_by, created_at, difference, reported } =
              movements[0]!;
            const left = difference === null ? null : unexplainedDifference(difference, reported);
            return (
              <li key={shift_id} className="rounded-lg border border-border/60 p-3">
                <p className="font-semibold">{references?.unitNames[unit_id] ?? "Unidade"}</p>
                <p className="text-xs text-muted-foreground">
                  Informado por {references?.names[reported_by] ?? "Colaborador"} ·{" "}
                  {new Date(created_at).toLocaleString("pt-BR")}
                </p>
                {difference === null || left === null ? null : (
                  <p
                    className={`mt-2 rounded-md p-2 text-sm ${left === 0 ? "bg-primary/10" : "bg-destructive/10 text-destructive"}`}
                  >
                    Diferença do repasse: {signed(difference)}.{" "}
                    {left === 0
                      ? "O que foi informado explica o valor exato."
                      : `Mesmo com o que foi informado, ${left > 0 ? "sobram" : "faltam"} ${formatBRL(Math.abs(left))} sem explicação.`}
                  </p>
                )}
                <ul className="divide-y divide-border/60">
                  {movements.map((m) => (
                    <li key={m.id} className="flex gap-3 py-3 last:pb-0">
                      {m.photo_url ? (
                        <ReceiptThumb path={m.photo_url} alt={`Comprovante de ${m.description}`} />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          {m.transaction_type === "income" ? "Venda" : "Despesa"} de{" "}
                          {formatBRL(m.amount)} · {m.category}
                        </p>
                        <p className="break-words text-sm">{m.description}</p>
                        <p className="text-xs text-muted-foreground">
                          Dia {m.occurred_on.split("-").reverse().join("/")}
                        </p>
                        {m.transaction_type === "expense" && !m.photo_url ? (
                          <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning">
                            <AlertTriangle className="size-3.5" aria-hidden /> Sem foto do
                            comprovante
                          </p>
                        ) : null}
                        {rejecting === m.id ? (
                          <div className="mt-3 space-y-2">
                            <Input
                              autoFocus
                              aria-label="Motivo da recusa"
                              placeholder="Motivo da recusa"
                              maxLength={300}
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={decision.isPending || note.trim().length < 5}
                                onClick={() => decision.mutate({ id: m.id, approve: false })}
                              >
                                Confirmar recusa
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setRejecting(null)}>
                                Voltar
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              disabled={decision.isPending}
                              onClick={() => decision.mutate({ id: m.id, approve: true })}
                            >
                              <Check className="size-4" /> Aprovar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={decision.isPending}
                              onClick={() => {
                                setNote("");
                                setRejecting(m.id);
                              }}
                            >
                              <X className="size-4" /> Recusar
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      {byShift.size > 0 ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Aprovar não encerra a divergência: depois de apurar, encerre em Hoje.
        </p>
      ) : null}
    </section>
  );
}
