import { useMemo, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAuditorReferences } from "@/hooks/use-auditor-data";
import { supabase } from "@/integrations/supabase/client";
import {
  csvToMatrix,
  decodeStatementBytes,
  parseCardStatement,
  reconcileCards,
  type CardMethod,
  type CardReconciliationRow,
  type CardReconciliationStatus,
  type CardSale,
  type ParsedStatement,
} from "@/lib/card-reconciliation";
import { formatBRL } from "@/lib/cash";
import { friendlyError } from "@/lib/errors";

const PAGE_SIZE = 1000;
const MANAUS_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus" });

const STATUS: Record<
  CardReconciliationStatus,
  { label: string; variant: "secondary" | "destructive" | "outline" }
> = {
  matched: { label: "Conciliado", variant: "secondary" },
  missing_in_cash: { label: "Falta lançar no caixa", variant: "destructive" },
  extra_in_cash: { label: "Lançado a mais no caixa", variant: "outline" },
};

function brDate(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

async function readStatement(file: File): Promise<ParsedStatement> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) {
    throw new Error("Planilhas antigas (.xls) não são lidas. Exporte o extrato em CSV ou .xlsx.");
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    return parseCardStatement(await readSheet(file));
  }
  return parseCardStatement(csvToMatrix(decodeStatementBytes(await file.arrayBuffer())));
}

async function fetchSystemCardSales(unitId: string, from: string, to: string) {
  const sales: CardSale[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, amount, payment_method, created_at")
      .eq("transaction_type", "income")
      .eq("unit_id", unitId)
      .in("payment_method", ["Débito", "Crédito"])
      .is("reversed_at", null)
      .is("reverses_transaction_id", null)
      .gte("created_at", `${from}T00:00:00-04:00`)
      .lte("created_at", `${to}T23:59:59.999-04:00`)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    for (const t of data ?? []) {
      sales.push({
        date: MANAUS_DAY.format(new Date(t.created_at)),
        method: t.payment_method as CardMethod,
        amount: Number(t.amount),
      });
    }
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  return sales;
}

export function CardReconciliation() {
  const { data: refs } = useAuditorReferences();
  const units = refs?.units ?? [];
  const [unitId, setUnitId] = useState("");
  const [statement, setStatement] = useState<ParsedStatement | null>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<CardReconciliationRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);

  const period = useMemo(() => {
    if (!statement || statement.sales.length === 0) return null;
    const dates = statement.sales.map((s) => s.date).sort();
    return { from: dates[0]!, to: dates[dates.length - 1]! };
  }, [statement]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = await readStatement(file);
      if (parsed.sales.length === 0) {
        throw new Error("Nenhuma venda de débito ou crédito encontrada no arquivo.");
      }
      setStatement(parsed);
      setFileName(file.name);
      setRows(null);
    } catch (error) {
      setStatement(null);
      setFileName("");
      setRows(null);
      toast.error("Não consegui ler o extrato", { description: friendlyError(error) });
    }
  }

  async function run() {
    if (!statement || !period) return;
    if (!unitId) {
      toast.error("Selecione a unidade da maquininha.");
      return;
    }
    setLoading(true);
    try {
      const system = await fetchSystemCardSales(unitId, period.from, period.to);
      setRows(reconcileCards(statement.sales, system));
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setLoading(false);
    }
  }

  const totals = useMemo(() => {
    if (!rows) return null;
    const sum = (method: CardMethod, key: "machineTotal" | "systemTotal") =>
      rows.filter((r) => r.method === method).reduce((s, r) => s + Math.round(r[key] * 100), 0) /
      100;
    return (["Débito", "Crédito"] as CardMethod[]).map((method) => ({
      method,
      machine: sum(method, "machineTotal"),
      system: sum(method, "systemTotal"),
    }));
  }, [rows]);

  const visible = (rows ?? []).filter((r) => !onlyIssues || r.status !== "matched");

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-card p-4">
        <h2 className="text-lg font-semibold">Conciliação das maquininhas</h2>
        <p className="text-sm text-muted-foreground">
          Importe o extrato de vendas da maquininha (CSV ou Excel) e compare, por dia, os totais de
          débito e crédito com o que foi lançado no caixa da unidade.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <Label>Extrato da maquininha</Label>
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm">
              <Upload className="size-4 shrink-0" />
              <span className="truncate">{fileName || "Selecionar arquivo"}</span>
              <input
                type="file"
                accept=".csv,.txt,.xlsx,text/csv"
                className="hidden"
                data-testid="card-statement-input"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="space-y-1">
            <Label htmlFor="card-unit">Unidade</Label>
            <select
              id="card-unit"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                setRows(null);
              }}
            >
              <option value="">Selecione…</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button className="w-full" onClick={run} disabled={loading || !statement}>
              {loading && <Loader2 className="mr-2 size-4 animate-spin" />}Conferir maquininha
            </Button>
          </div>
        </div>
        {statement && period && (
          <p className="mt-2 text-xs text-muted-foreground">
            {statement.sales.length} vendas de cartão no arquivo ·{" "}
            {formatBRL(statement.sales.reduce((s, r) => s + r.amount, 0))} · de{" "}
            {brDate(period.from)} a {brDate(period.to)}
            {statement.pixRows > 0 ? ` · ${statement.pixRows} vendas Pix fora da conferência` : ""}
            {statement.ignoredRows > 0
              ? ` · ${statement.ignoredRows} linhas ignoradas (canceladas ou sem valor)`
              : ""}
          </p>
        )}
      </div>

      {totals && (
        <div className="grid gap-3 md:grid-cols-2">
          {totals.map((t) => {
            const diff = Math.round((t.system - t.machine) * 100) / 100;
            return (
              <div key={t.method} className="rounded-lg border bg-card p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.method}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Maquininha</p>
                    <p className="font-semibold tabular-nums">{formatBRL(t.machine)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Caixa</p>
                    <p className="font-semibold tabular-nums">{formatBRL(t.system)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Diferença</p>
                    <p
                      className={`font-semibold tabular-nums ${diff === 0 ? "text-primary" : "text-destructive"}`}
                    >
                      {formatBRL(diff)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {rows && (
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex gap-2">
            <Button
              size="sm"
              variant={onlyIssues ? "outline" : "default"}
              onClick={() => setOnlyIssues(false)}
            >
              Todos os dias
            </Button>
            <Button
              size="sm"
              variant={onlyIssues ? "default" : "outline"}
              onClick={() => setOnlyIssues(true)}
            >
              Só divergências
            </Button>
          </div>
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nada para mostrar.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="card-reconciliation-table">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Dia</th>
                    <th className="pr-3 font-medium">Tipo</th>
                    <th className="pr-3 font-medium">Maquininha</th>
                    <th className="pr-3 font-medium">Caixa</th>
                    <th className="pr-3 font-medium">Diferença</th>
                    <th className="font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => (
                    <tr key={`${r.date}-${r.method}`} className="border-t">
                      <td className="whitespace-nowrap py-2 pr-3">{brDate(r.date)}</td>
                      <td className="pr-3">{r.method}</td>
                      <td className="whitespace-nowrap pr-3 tabular-nums">
                        {formatBRL(r.machineTotal)}{" "}
                        <span className="text-xs text-muted-foreground">({r.machineCount})</span>
                      </td>
                      <td className="whitespace-nowrap pr-3 tabular-nums">
                        {formatBRL(r.systemTotal)}{" "}
                        <span className="text-xs text-muted-foreground">({r.systemCount})</span>
                      </td>
                      <td className="whitespace-nowrap pr-3 tabular-nums">
                        {formatBRL(r.difference)}
                      </td>
                      <td>
                        <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
