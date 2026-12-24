import { Inbox } from "lucide-react";
import { ChangeRequests } from "@/components/change-requests";
import { DiagnosesToReview } from "@/components/diagnoses-to-review";
import { PendingMovements } from "@/components/pending-movements";
import { PendingWithdrawals } from "@/components/pending-withdrawals";
import { PixApprovals } from "@/components/pix-approvals";
import { Button } from "@/components/ui/button";
import { UserApprovals } from "@/components/user-approvals";
import { usePendingCounts } from "@/hooks/use-pending-work";
import { PENDING_KINDS, pendingTotal, type PendingKind } from "@/lib/pending-work";

const SECTIONS: Record<PendingKind, () => React.ReactNode> = {
  diagnoses: () => <DiagnosesToReview />,
  movements: () => <PendingMovements />,
  requests: () => <ChangeRequests />,
  users: () => <UserApprovals />,
  withdrawals: () => <PendingWithdrawals />,
  pix: () => <PixApprovals />,
};

const sectionId = (kind: PendingKind) => `pendencias-${kind}`;

/** Fila única do Auditor: tudo que espera uma decisão, com atalho para cada parte. */
export function PendingWork() {
  const { counts } = usePendingCounts();
  return (
    <div className="space-y-4">
      <nav aria-label="Ir para" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {PENDING_KINDS.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            className="surface-panel cursor-pointer p-3 text-left hover:border-primary"
            onClick={() =>
              document
                .getElementById(sectionId(kind))
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
          >
            <span
              className={`block text-2xl font-semibold ${counts[kind] ? "text-destructive" : "text-muted-foreground"}`}
            >
              {counts[kind] ?? "—"}
            </span>
            <span className="text-xs text-muted-foreground">{label}</span>
          </button>
        ))}
      </nav>
      {PENDING_KINDS.map(({ kind }) => (
        <div key={kind} id={sectionId(kind)} className="scroll-mt-4">
          {SECTIONS[kind]()}
        </div>
      ))}
    </div>
  );
}

/** Resumo da tela Hoje. */
export function PendingSummary({ onOpen }: { onOpen: () => void }) {
  const { counts, failed } = usePendingCounts();
  const total = pendingTotal(counts);
  const loading = !failed && PENDING_KINDS.some(({ kind }) => counts[kind] === null);
  const parts = PENDING_KINDS.filter(({ kind }) => counts[kind]).map(
    ({ kind, label }) => `${label}: ${counts[kind]}`,
  );
  return (
    <section className="surface-panel flex flex-wrap items-center justify-between gap-3 p-5">
      <div className="flex min-w-0 items-start gap-3">
        <Inbox className="mt-1 size-5 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="text-lg">
            {total > 0
              ? `${total} ${total === 1 ? "pendência" : "pendências"}`
              : loading
                ? "Conferindo pendências…"
                : failed
                  ? "Pendências não conferidas"
                  : "Nenhuma pendência"}
          </h2>
          {parts.length > 0 ? (
            <p className="text-sm text-muted-foreground">{parts.join(" · ")}</p>
          ) : null}
          {failed ? (
            <p className="text-sm text-destructive">
              Parte das pendências não carregou; pode haver mais.
            </p>
          ) : null}
        </div>
      </div>
      <Button size="sm" variant="secondary" onClick={onOpen}>
        Abrir pendências
      </Button>
    </section>
  );
}
