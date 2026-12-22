import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBRL } from "@/lib/cash";
import { manausDateTime, type InvestigationResult } from "@/lib/shift-investigation";
import { investigateShift } from "@/lib/shift-investigation.functions";

const RISK: Record<string, { label: string; className: string }> = {
  baixo: { label: "Risco baixo", className: "bg-primary/15 text-primary" },
  medio: { label: "Risco médio · investigar", className: "bg-warning/20 text-warning-foreground" },
  alto: {
    label: "Risco alto · agir hoje",
    className: "bg-destructive text-destructive-foreground",
  },
};

const STAGE_LABEL = { abertura: "na abertura", fechamento: "no fechamento", repasse: "no repasse" };

function Report({ result }: { result: Extract<InvestigationResult, { ok: true }> }) {
  const { facts, report } = result;
  const risk = RISK[report.risk] ?? RISK["medio"]!;
  return (
    <div className="space-y-4 text-sm" data-testid="shift-investigation-report">
      <div className="rounded-lg border border-border/60 bg-muted/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">
            {facts.difference
              ? `${facts.difference.kind === "falta" ? "Falta" : "Sobra"} de ${formatBRL(facts.difference.amount)} ${STAGE_LABEL[facts.difference.stage]}`
              : "Turno sem diferença de caixa"}
          </p>
          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${risk.className}`}>
            {risk.label}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Fechado por {facts.operatorName} · aberto em {manausDateTime(facts.openedAt)}
          {facts.closedAt ? ` · fechado em ${manausDateTime(facts.closedAt)}` : ""} ·{" "}
          {facts.transactionCount} {facts.transactionCount === 1 ? "lançamento" : "lançamentos"}
        </p>
      </div>

      <p className="text-base font-semibold leading-snug">{report.headline}</p>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          O que a IA identificou
        </h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {report.findings.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ol>
      </section>

      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Hipóteses prováveis
        </h3>
        <ul className="mt-2 space-y-2">
          {report.hypotheses.map((item, index) => (
            <li key={index} className="rounded-lg border border-border/60 p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold">{item.title}</p>
                <span className="shrink-0 font-semibold text-primary">
                  {Math.round(item.probability)}%
                </span>
              </div>
              <p className="mt-1 text-muted-foreground">{item.reasoning}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-primary/40 bg-primary/5 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-primary">
          Ação recomendada
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {report.actions.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </section>

      <details className="rounded-lg border border-border/60 p-3">
        <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Pistas calculadas pelo sistema ({facts.signals.length})
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {facts.signals.map((signal, index) => (
            <li key={index}>{signal.text}</li>
          ))}
        </ul>
      </details>

      <p className="text-xs text-muted-foreground">
        {report.dataLimits} Este diagnóstico é uma leitura automática dos lançamentos: aponta
        hipóteses para conferir, não é prova contra ninguém.
      </p>
    </div>
  );
}

export function ShiftInvestigationButton({
  shiftId,
  title,
  variant = "secondary",
  className,
}: {
  shiftId: string;
  title: string;
  variant?: "secondary" | "ghost";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const investigate = useServerFn(investigateShift);
  // A análise só roda quando o gestor abre o diálogo, e fica guardada enquanto
  // o painel estiver aberto: reabrir não gera uma nova chamada à IA.
  const query = useQuery({
    queryKey: ["shift-investigation", shiftId],
    queryFn: () => investigate({ data: { shiftId } }),
    enabled: open,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const result = query.data;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant}
        {...(className ? { className } : {})}
        onClick={() => setOpen(true)}
      >
        <Sparkles className="size-4" aria-hidden /> Investigar com IA
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Diagnóstico da IA</DialogTitle>
            <DialogDescription>{title}</DialogDescription>
          </DialogHeader>

          {query.isFetching ? (
            <div
              className="flex items-center gap-3 rounded-lg bg-muted/50 p-4 text-sm"
              role="status"
            >
              <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-hidden />
              <span>
                A IA está lendo os lançamentos, contagens e o histórico deste turno. Leva até um
                minuto.
              </span>
            </div>
          ) : query.isError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              Não foi possível analisar este turno agora. Tente de novo.
            </p>
          ) : result && !result.ok ? (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {result.error}
            </p>
          ) : result ? (
            <Report result={result} />
          ) : null}

          {!query.isFetching && (result || query.isError) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <p className="text-xs text-muted-foreground">
                {result?.ok ? `Gerado em ${manausDateTime(result.generatedAt)}` : ""}
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => query.refetch()}>
                <RefreshCw className="size-4" aria-hidden /> Analisar de novo
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
