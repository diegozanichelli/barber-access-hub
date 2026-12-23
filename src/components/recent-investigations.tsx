import { Sparkles } from "lucide-react";
import { ShiftInvestigationButton, InvestigationSummary } from "@/components/shift-investigation";
import { useAiScore } from "@/hooks/use-shift-verdicts";
import { useInvestigationCatchUp, useRecentInvestigations } from "@/hooks/use-saved-investigations";

/**
 * Relatórios da IA dos últimos dias. Uma diferença no fechamento seguida de
 * repasse que confere termina como "Fechado" e não entra em "Divergências
 * ativas"; é aqui que o Auditor fica sabendo dela.
 */
export function RecentInvestigations() {
  useInvestigationCatchUp();
  const { data: groups = [] } = useRecentInvestigations();
  const { data: score } = useAiScore();
  if (groups.length === 0) return null;

  return (
    <section className="surface-panel p-5">
      <h2 className="flex items-center gap-2 text-lg">
        <Sparkles className="size-5 text-primary" aria-hidden /> Diagnósticos da IA
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Turnos analisados nos últimos 7 dias, inclusive os que já foram repassados.
      </p>
      {score && score.total > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Nos {score.total} casos com causa confirmada, a IA acertou {score.acertou}, acertou em
          parte {score.parcial} e errou {score.errou}.
        </p>
      ) : null}
      <ul className="mt-4 space-y-3">
        {groups.map((saved) => {
          const latest = saved[0]!;
          return (
            <li key={latest.shiftId} className="rounded-lg border border-border/60 p-3">
              <p className="text-sm font-semibold">
                {latest.facts.unitName} · fechado por {latest.facts.operatorName}
              </p>
              <InvestigationSummary saved={latest} />
              <ShiftInvestigationButton
                shiftId={latest.shiftId}
                title={`${latest.facts.unitName} · fechado por ${latest.facts.operatorName}`}
                saved={saved}
                className="mt-2"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
