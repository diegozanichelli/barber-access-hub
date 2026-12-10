import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { formatBRL } from "@/lib/cash";
import {
  buildDreByUnit,
  buildDreRows,
  buildDreTotal,
  EMPTY_DRE,
  monthRange,
  type DreTransaction,
  type DreWithdrawal,
} from "@/lib/dre";
import {
  exportDreExcel,
  exportDrePdf,
  preloadDreExporters,
  type DreExpenseLine,
  type DreExportInput,
} from "@/lib/dre-export";
import { friendlyError } from "@/lib/errors";
import { splitExpenseDescription } from "@/lib/expense-categories";

const PAGE_SIZE = 1000;
const ALL = "all";
const MANAUS = "America/Manaus";

type TxRow = DreTransaction & { created_at: string };

function currentMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: MANAUS }).format(new Date()).slice(0, 7);
}

function monthLabel(month: string) {
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

async function fetchMonth(month: string) {
  const { start, endExclusive } = monthRange(month);
  const transactions: TxRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("transactions")
      .select(
        "id, unit_id, transaction_type, category, payment_method, amount, description, reversed_at, reverses_transaction_id, created_at",
      )
      .gte("created_at", start)
      .lt("created_at", endExclusive)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    transactions.push(...((data ?? []) as TxRow[]));
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  const withdrawals: DreWithdrawal[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("partner_withdrawals")
      .select("id, unit_id, amount, status, created_at")
      .gte("created_at", start)
      .lt("created_at", endExclusive)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    withdrawals.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return { transactions, withdrawals };
}

export function DreReport() {
  const [month, setMonth] = useState(currentMonth);
  const [unitId, setUnitId] = useState(ALL);
  const [exporting, setExporting] = useState<"pdf" | "excel" | null>(null);

  useEffect(() => preloadDreExporters(), []);

  const unitsQuery = useQuery({
    queryKey: ["dre-units"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("units").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const validMonth = /^\d{4}-\d{2}$/.test(month);
  const report = useQuery({
    queryKey: ["dre", month],
    queryFn: () => fetchMonth(month),
    enabled: validMonth,
  });

  const units = unitsQuery.data ?? [];

  const view = useMemo(() => {
    const transactions = report.data?.transactions ?? [];
    const withdrawals = report.data?.withdrawals ?? [];
    const byUnit = buildDreByUnit(transactions, withdrawals);
    const shown = unitId === ALL ? units : units.filter((u) => u.id === unitId);
    const summaries = shown.map((u) => byUnit[u.id] ?? EMPTY_DRE);
    const columns = shown.map((u) => u.name);
    if (unitId === ALL) {
      summaries.push(buildDreTotal(transactions, withdrawals));
      columns.push("Rede");
    }
    const unitName = Object.fromEntries(units.map((u) => [u.id, u.name]));
    const expenses: DreExpenseLine[] = transactions
      .filter(
        (t) =>
          t.category === "Despesa" &&
          !t.reversed_at &&
          !t.reverses_transaction_id &&
          (unitId === ALL || t.unit_id === unitId),
      )
      .map((t) => {
        const { category, text } = splitExpenseDescription(t.description);
        return {
          date: new Date(t.created_at).toLocaleString("pt-BR", {
            timeZone: MANAUS,
            dateStyle: "short",
            timeStyle: "short",
          }),
          unit: unitName[t.unit_id] ?? "Unidade",
          category,
          text,
          amount: Number(t.amount),
        };
      });
    return { columns, rows: buildDreRows(summaries), expenses };
  }, [report.data, units, unitId]);

  async function runExport(kind: "pdf" | "excel") {
    const scope =
      unitId === ALL
        ? "Todas as unidades"
        : (units.find((u) => u.id === unitId)?.name ?? "Unidade");
    const input: DreExportInput = {
      period: monthLabel(month),
      scope,
      columns: view.columns,
      rows: view.rows,
      expenses: view.expenses,
      fileBase: `dre-${month}-${scope
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}`,
    };
    setExporting(kind);
    try {
      if (kind === "pdf") await exportDrePdf(input);
      else await exportDreExcel(input);
    } catch (error) {
      toast.error("Erro ao gerar o arquivo", { description: friendlyError(error) });
    } finally {
      setExporting(null);
    }
  }

  const ready = report.isSuccess && unitsQuery.isSuccess;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">DRE e fechamento mensal</h2>
        <p className="text-sm text-muted-foreground">
          Faturamento, despesas por categoria, sangrias e retiradas de sócios de cada unidade no
          mês.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="dre-month">Mês</Label>
            <Input
              id="dre-month"
              type="month"
              value={month}
              max={currentMonth()}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dre-unit">Unidade</Label>
            <select
              id="dre-unit"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
            >
              <option value={ALL}>Todas as unidades</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2 md:col-span-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={!ready || exporting !== null}
              onClick={() => runExport("pdf")}
            >
              {exporting === "pdf" ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <FileText className="mr-2 size-4" />
              )}
              Baixar PDF
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              disabled={!ready || exporting !== null}
              onClick={() => runExport("excel")}
            >
              {exporting === "excel" ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="mr-2 size-4" />
              )}
              Baixar Excel
            </Button>
          </div>
        </div>
      </div>

      {report.isError || unitsQuery.isError ? (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {friendlyError(report.error ?? unitsQuery.error)}
        </p>
      ) : !ready ? (
        <div className="flex justify-center rounded-lg border bg-card p-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-max text-sm" data-testid="dre-table">
              <thead>
                <tr className="border-b text-right text-muted-foreground">
                  <th className="sticky left-0 bg-card px-4 py-3 text-left font-medium">
                    {monthLabel(month)}
                  </th>
                  {view.columns.map((c) => (
                    <th key={c} className="whitespace-nowrap px-4 py-3 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) =>
                  row.kind === "section" ? (
                    <tr key={row.label} className="border-b bg-muted">
                      <th
                        colSpan={view.columns.length + 1}
                        className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        <span className="sticky left-4">{row.label}</span>
                      </th>
                    </tr>
                  ) : (
                    <tr
                      key={row.label}
                      className={`border-b last:border-b-0 ${
                        row.kind === "result"
                          ? "bg-primary/10 font-semibold"
                          : row.kind === "total"
                            ? "font-semibold"
                            : ""
                      }`}
                    >
                      <th
                        scope="row"
                        className={`sticky left-0 max-w-[16rem] px-4 py-2 text-left font-[inherit] ${
                          row.kind === "result" ? "bg-accent" : "bg-card"
                        }`}
                      >
                        {row.label}
                      </th>
                      {row.values.map((v, i) => (
                        <td
                          key={i}
                          className={`whitespace-nowrap px-4 py-2 text-right tabular-nums ${
                            v < 0 ? "text-destructive" : ""
                          }`}
                        >
                          {formatBRL(v)}
                        </td>
                      ))}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <h3 className="font-semibold">Despesas do mês ({view.expenses.length})</h3>
            {view.expenses.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nenhuma despesa neste mês.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Data</th>
                      <th className="pr-3 font-medium">Unidade</th>
                      <th className="pr-3 font-medium">Categoria</th>
                      <th className="pr-3 font-medium">Descrição</th>
                      <th className="text-right font-medium">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.expenses.map((e, i) => (
                      <tr key={i} className="border-t align-top">
                        <td className="whitespace-nowrap py-2 pr-3">{e.date}</td>
                        <td className="whitespace-nowrap pr-3">{e.unit}</td>
                        <td className="whitespace-nowrap pr-3">{e.category}</td>
                        <td className="min-w-[14rem] whitespace-pre-line pr-3">{e.text}</td>
                        <td className="whitespace-nowrap text-right tabular-nums">
                          {formatBRL(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
