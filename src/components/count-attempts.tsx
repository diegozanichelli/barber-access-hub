import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuditorReferences } from "@/hooks/use-auditor-data";
import { formatBRL } from "@/lib/cash";
import {
  attemptDifference,
  COUNT_TYPE_LABELS,
  groupCountAttempts,
  recountsByPerson,
  type CountAttempt,
} from "@/lib/count-attempts";
import { countAttemptsTable } from "@/lib/count-attempts-database";
import { manausDateTime } from "@/lib/shift-investigation";

const DAYS = 30;
const PAGE = 1000;

async function loadAttempts(): Promise<CountAttempt[]> {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const rows: CountAttempt[] = [];
  for (;;) {
    const { data, error } = await countAttemptsTable(supabase)
      .select(
        "id, unit_id, shift_id, count_type, counted_by, counted_total, expected_total, matched, created_at",
      )
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return rows;
  }
}

/**
 * Contagens que precisaram ser refeitas, inclusive as que bateram no fim e por
 * isso não aparecem como divergência em nenhum outro lugar.
 */
export function CountAttempts() {
  const { data: references } = useAuditorReferences();
  const { data, isError } = useQuery({
    queryKey: ["count-attempts"],
    refetchInterval: 60_000,
    queryFn: loadAttempts,
  });
  const sequences = useMemo(() => groupCountAttempts(data ?? []), [data]);
  const recounted = sequences.filter((sequence) => sequence.attempts.length > 1);
  const people = recountsByPerson(sequences);
  const nameOf = (id: string) => references?.names[id] ?? "Usuário";

  return (
    <section className="surface-panel p-5">
      <h2 className="flex items-center gap-2 text-lg">
        <RefreshCw className="size-5 text-primary" aria-hidden /> Contagens refeitas
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Últimos {DAYS} dias. Recontar é normal; observe quem refaz com frequência ou chega ao valor
        aos poucos.
      </p>

      {isError ? (
        <p className="mt-3 text-sm text-destructive">
          Não foi possível carregar as tentativas de contagem.
        </p>
      ) : !data ? (
        <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
      ) : recounted.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Nenhuma contagem refeita entre {sequences.length} registradas.
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-wrap gap-2 text-xs">
            {people.map((person) => (
              <li key={person.countedBy} className="rounded-full bg-muted px-3 py-1">
                <strong>{nameOf(person.countedBy)}</strong>: {person.recounted} de {person.total}{" "}
                contagens
              </li>
            ))}
          </ul>
          <ul className="mt-4 max-h-96 space-y-3 overflow-y-auto">
            {recounted.map((sequence) => (
              <li key={sequence.key} className="rounded-lg border border-border/60 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {references?.unitNames[sequence.unitId] ?? "Unidade"} ·{" "}
                    {COUNT_TYPE_LABELS[sequence.countType]} · {nameOf(sequence.countedBy)}
                  </p>
                  <span
                    className={`text-xs font-semibold ${sequence.matched ? "text-muted-foreground" : "text-destructive"}`}
                  >
                    {sequence.matched
                      ? `Bateu na ${sequence.attempts.length}ª tentativa`
                      : `Não bateu em ${sequence.attempts.length} tentativas`}
                  </span>
                </div>
                <ol className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {sequence.attempts.map((attempt) => {
                    const difference = attemptDifference(attempt);
                    return (
                      <li key={attempt.id}>
                        {manausDateTime(attempt.created_at)} · contou{" "}
                        {formatBRL(attempt.counted_total)}
                        {attempt.matched
                          ? " · conferiu"
                          : difference === null
                            ? " · não conferiu"
                            : ` · ${difference < 0 ? "faltavam" : "sobravam"} ${formatBRL(Math.abs(difference))}`}
                      </li>
                    );
                  })}
                </ol>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
