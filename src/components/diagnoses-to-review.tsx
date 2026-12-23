import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { InvestigationCard } from "@/components/recent-investigations";
import { useDiagnosesToReview } from "@/hooks/use-saved-investigations";
import { friendlyError } from "@/lib/errors";

/** Diagnósticos da IA que ainda esperam a causa real confirmada pelo Auditor. */
export function DiagnosesToReview() {
  const { data, isError, error } = useDiagnosesToReview();
  return (
    <section className="surface-panel p-5">
      <div className="flex items-center gap-2">
        <Sparkles className="size-5 text-primary" aria-hidden />
        <h2 className="text-lg">Diagnósticos para revisar</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Apure e registre a causa real em Ver diagnóstico; só então o turno sai da fila. Se apurou e
        não descobriu, escolha “Apurado e sem explicação”, em vez de um palpite.
      </p>
      {data ? (
        data.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {data.map((saved) => (
              <InvestigationCard key={saved[0]!.shiftId} saved={saved} />
            ))}
          </ul>
        ) : (
          <div className="mt-6 flex items-center gap-2 rounded-lg border border-dashed border-border/60 p-4 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-primary" aria-hidden />
            Nenhum diagnóstico esperando a causa real.
          </div>
        )
      ) : isError ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {friendlyError(error)}
        </p>
      ) : (
        <div className="mt-6 flex justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
        </div>
      )}
    </section>
  );
}
