import { AlertTriangle, CheckCircle2, HandCoins, Loader2 } from "lucide-react";
import { ReceiptThumb } from "@/components/receipt-thumb";
import { useAuditorReferences } from "@/hooks/use-auditor-data";
import { usePendingWithdrawals } from "@/hooks/use-pending-work";
import { formatBRL } from "@/lib/cash";
import { friendlyError } from "@/lib/errors";

/** Só leitura: a confirmação é do próprio sócio (`respond_partner_withdrawal`). */
export function PendingWithdrawals() {
  const { data, isLoading, isError, error } = usePendingWithdrawals();
  const { data: references } = useAuditorReferences();
  const rows = data ?? [];

  return (
    <section className="surface-panel p-5">
      <div className="flex items-center gap-2">
        <HandCoins className="size-5 text-primary" aria-hidden />
        <h2 className="text-lg">Retiradas de sócio não confirmadas</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Só o sócio confirma ou contesta, entrando com o login de sócio. Aqui você vê quem cobrar.
      </p>

      {isLoading ? (
        <div className="mt-6 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
        </div>
      ) : isError ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {friendlyError(error)}
        </p>
      ) : rows.length === 0 ? (
        <div className="mt-6 flex items-center gap-2 rounded-lg border border-dashed border-border/60 p-4 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-primary" aria-hidden />
          Nenhuma retirada aguardando o sócio.
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((w) => (
            <li key={w.id} className="flex gap-3 rounded-lg border border-border/60 p-3">
              {w.photo_url ? (
                <ReceiptThumb
                  path={w.photo_url}
                  alt={`Comprovante da retirada ${formatBRL(w.amount)}`}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-primary">{formatBRL(Number(w.amount))}</p>
                <p className="text-sm">
                  Aguardando {references?.names[w.partner_id] ?? "o sócio"} ·{" "}
                  {w.source === "drawer" ? "Gaveta" : "Cofre"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {references?.unitNames[w.unit_id] ?? "Unidade"} · registrada por{" "}
                  {references?.names[w.created_by] ?? "Colaborador"} ·{" "}
                  {new Date(w.created_at).toLocaleString("pt-BR")}
                </p>
                {w.note ? <p className="mt-1 text-xs text-muted-foreground">{w.note}</p> : null}
                {w.photo_url ? null : (
                  <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning">
                    <AlertTriangle className="size-3.5" aria-hidden /> Sem foto do comprovante
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
