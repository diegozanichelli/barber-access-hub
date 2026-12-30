import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Download, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ReceiptThumb } from "@/components/receipt-thumb";
import { BlindCalculator } from "@/components/blind-calculator";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatBRL } from "@/lib/cash";
import { downloadCSV, toCSV } from "@/lib/csv";
import { hojeManaus, intervaloManausUtc } from "@/lib/ponte-caixa";
import { formatShiftDuration, isLongShift, shiftDurationMs } from "@/lib/shift-duration";
import { friendlyError } from "@/lib/errors";
import { splitExpenseDescription } from "@/lib/expense-categories";
import { auditCashSummary } from "@/lib/audit-cash-summary";
import { editSangria, relaunchSangria } from "@/lib/sangria-edit.functions";
import { useSessionProfile } from "@/hooks/use-session-profile";
import { archiveEmptyOpening, correctOpeningOnServer } from "@/lib/opening-admin.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuditorReferences, type ShiftRow, type TransactionRow } from "@/hooks/use-auditor-data";
import type { CashQuantities } from "@/lib/cash";
import {
  displayedIncomeCategory,
  PAYMENT_METHODS,
  UPGRADE_DESCRIPTION_MARKER,
} from "@/lib/transactions";

const ALL = "__all__";
const CATEGORIES = [
  "Bebida",
  "Assinatura Nova",
  "Renovação",
  "Upgrade",
  "Serviços",
  "Produtos",
  "Despesa",
  "Sangria",
] as const;
const PAGE_SIZE = 25;
const SHIFT_PAGE_SIZE = 10;
type CategoryFilter = (typeof CATEGORIES)[number] | typeof ALL;
type PaymentFilter = (typeof PAYMENT_METHODS)[number] | typeof ALL;

export function AuditFeed({ selectedUnitId }: { selectedUnitId?: string }) {
  const queryClient = useQueryClient();
  const { data: sessionProfile } = useSessionProfile();
  const editSangriaOnServer = useServerFn(editSangria);
  const [editingSangria, setEditingSangria] = useState<TransactionRow | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editReason, setEditReason] = useState("");
  const editMutation = useMutation({
    mutationFn: editSangriaOnServer,
    onSuccess: async () => {
      await Promise.all(
        [
          "audit-transactions",
          "auditor-data",
          "shift-transactions",
          "audit-shift-feed",
          "audit-shift-feed-transactions",
          "audit-shift-history",
          "transaction-change-requests",
          "partner-balances",
          "dre",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      setEditingSangria(null);
      toast.success("Sangria corrigida", {
        description: "O valor anterior e o motivo ficaram registrados na auditoria.",
      });
    },
    onError: (error) =>
      toast.error("Erro ao editar sangria", { description: friendlyError(error) }),
  });
  const relaunchSangriaOnServer = useServerFn(relaunchSangria);
  const [relaunching, setRelaunching] = useState(false);
  const relaunchMutation = useMutation({
    mutationFn: relaunchSangriaOnServer,
    onSuccess: async () => {
      await Promise.all(
        [
          "audit-transactions",
          "auditor-data",
          "shift-transactions",
          "audit-shift-feed",
          "audit-shift-feed-transactions",
          "audit-shift-history",
          "partner-balances",
          "dre",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      setEditingSangria(null);
      toast.success("Sangria relançada", {
        description:
          "O valor correto entrou no turno. A original e o estorno continuam no histórico.",
      });
    },
    onError: (error) =>
      toast.error("Erro ao relançar sangria", { description: friendlyError(error) }),
  });
  const sangriaSaving = editMutation.isPending || relaunchMutation.isPending;
  const archiveEmptyOpeningOnServer = useServerFn(archiveEmptyOpening);
  const correctOpeningCompatibility = useServerFn(correctOpeningOnServer);
  const { data: references } = useAuditorReferences();
  const [unitId, setUnitId] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [category, setCategory] = useState<CategoryFilter>(ALL);
  const [paymentMethod, setPaymentMethod] = useState<PaymentFilter>(ALL);
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [day, setDay] = useState("");
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(0);
  const [viewMode, setViewMode] = useState<"shift" | "list">("shift");
  const [shiftPage, setShiftPage] = useState(0);
  const [pendingReversal, setPendingReversal] = useState<TransactionRow | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "opening"; id: string; label: string; amount: number; createdAt: string }
    | { kind: "transaction"; id: string; label: string; amount: number; createdAt: string }
    | null
  >(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [openingToCorrect, setOpeningToCorrect] = useState<{
    id: string;
    unitId: string;
    total: number;
    openedAt: string;
  } | null>(null);

  useEffect(() => setPage(0), [unitId, type, category, paymentMethod, order, day]);
  useEffect(() => setShiftPage(0), [unitId, day]);
  useEffect(() => {
    if (selectedUnitId) setUnitId(selectedUnitId);
  }, [selectedUnitId]);

  const reverseMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("reverse_transaction", {
        _transaction_id: id,
        _reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audit-transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["auditor-data"] }),
        queryClient.invalidateQueries({ queryKey: ["shift-transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-shift-feed"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-shift-feed-transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-shift-history"] }),
      ]);
      toast.success("Lançamento estornado", {
        description:
          "O valor incorreto foi neutralizado e o histórico de auditoria foi preservado.",
      });
      setPendingReversal(null);
      setReversalReason("");
    },
    onError: (error) =>
      toast.error("Erro ao estornar lançamento", { description: friendlyError(error) }),
  });

  const { data: openings = [] } = useQuery({
    queryKey: ["audit-active-openings", unitId],
    refetchInterval: 30_000,
    queryFn: async () => {
      let query = supabase
        .from("shifts")
        .select("id, unit_id, actual_opening_total, opened_at")
        .eq("status", "open")
        .order("opened_at", { ascending: false });
      if (unitId !== ALL) query = query.eq("unit_id", unitId);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  const correctOpeningMutation = useMutation({
    mutationFn: async ({
      shiftId,
      quantities,
      reason,
    }: {
      shiftId: string;
      quantities: CashQuantities;
      reason: string;
    }) =>
      correctOpeningCompatibility({
        data: { shiftId, quantities, reason },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audit-active-openings"] }),
        queryClient.invalidateQueries({ queryKey: ["auditor-data"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-shift"] }),
      ]);
      toast.success("Abertura corrigida", {
        description: "O caixa foi recalculado e a alteração ficou registrada na auditoria.",
      });
      setOpeningToCorrect(null);
    },
    onError: (error) =>
      toast.error("Erro ao corrigir abertura", { description: friendlyError(error) }),
  });
  const deleteOpeningMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("delete_empty_open_shift", {
        _shift_id: id,
        _reason: reason,
      });
      if (error?.code === "PGRST202" || error?.message.includes("schema cache")) {
        return archiveEmptyOpeningOnServer({ data: { shiftId: id, reason } });
      }
      if (error) throw error;
      return { mode: "deleted" as const };
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audit-active-openings"] }),
        queryClient.invalidateQueries({ queryKey: ["auditor-data"] }),
      ]);
      toast.success("Abertura removida", {
        description:
          result.mode === "archived"
            ? "A RPC ainda não estava publicada; a abertura foi retirada do caixa ativo e preservada no histórico."
            : "A cópia de auditoria foi preservada.",
      });
      setDeleteTarget(null);
      setDeleteReason("");
    },
    onError: (error) =>
      toast.error("Erro ao excluir abertura", { description: friendlyError(error) }),
  });
  const masterDeleteTransaction = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("master_delete_transaction", {
        _transaction_id: id,
        _reason: reason,
      });
      if (error?.code === "PGRST202" || error?.message.includes("schema cache")) {
        throw new Error(
          "Atualização do banco pendente. A exclusão foi bloqueada. Aplique a migração 20260819120000 e tente novamente.",
        );
      }
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["audit-transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["auditor-data"] }),
        queryClient.invalidateQueries({ queryKey: ["transaction-change-requests"] }),
        queryClient.invalidateQueries({ queryKey: ["audit-shift-feed"] }),
      ]);
      toast.success("Lançamento excluído", {
        description: "A cópia para auditoria foi preservada.",
      });
      setDeleteTarget(null);
      setDeleteReason("");
    },
    onError: (error) =>
      toast.error("Erro ao excluir lançamento", { description: friendlyError(error) }),
  });

  const { data: pageData, isLoading } = useQuery({
    queryKey: ["audit-transactions", page, unitId, type, category, paymentMethod, order, day],
    refetchInterval: 30_000,
    queryFn: async () => {
      let query = supabase
        .from("transactions")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: order === "asc" })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (unitId !== ALL) query = query.eq("unit_id", unitId);
      if (day) {
        const { inicio, fim } = intervaloManausUtc(day, day);
        query = query.gte("created_at", inicio).lte("created_at", fim);
      }
      if (type !== ALL) query = query.eq("transaction_type", type);
      if (category === "Upgrade") {
        query = query.eq("description", UPGRADE_DESCRIPTION_MARKER);
      } else if (category === "Renovação") {
        query = query
          .eq("category", category)
          .or(`description.is.null,description.neq.${UPGRADE_DESCRIPTION_MARKER}`);
      } else if (category !== ALL) {
        query = query.eq("category", category);
      }
      if (paymentMethod !== ALL) query = query.eq("payment_method", paymentMethod);
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: (data ?? []) as TransactionRow[], count: count ?? 0 };
    },
  });
  const rows = pageData?.rows ?? [];
  const count = pageData?.count ?? 0;

  const { data: shiftPageData, isLoading: isLoadingShifts } = useQuery({
    queryKey: ["audit-shift-feed", shiftPage, unitId, day],
    enabled: viewMode === "shift",
    refetchInterval: 30_000,
    queryFn: async () => {
      let query = supabase
        .from("shifts")
        .select("*", { count: "exact" })
        .order("status", { ascending: false })
        .order("opened_at", { ascending: false })
        .range(shiftPage * SHIFT_PAGE_SIZE, shiftPage * SHIFT_PAGE_SIZE + SHIFT_PAGE_SIZE - 1);
      if (unitId !== ALL) query = query.eq("unit_id", unitId);
      if (day) {
        const { inicio, fim } = intervaloManausUtc(day, day);
        query = query.gte("opened_at", inicio).lte("opened_at", fim);
      }
      const { data, error, count } = await query;
      if (error) throw error;
      return { rows: (data ?? []) as ShiftRow[], count: count ?? 0 };
    },
  });
  const shiftRows = shiftPageData?.rows ?? [];
  const shiftCount = shiftPageData?.count ?? 0;
  const shiftIds = shiftRows.map((shift) => shift.id);

  const { data: shiftTransactions = [], isLoading: isLoadingShiftTransactions } = useQuery({
    queryKey: ["audit-shift-feed-transactions", shiftIds, type, category, paymentMethod, order],
    enabled: viewMode === "shift" && shiftIds.length > 0,
    queryFn: async () => {
      let query = supabase
        .from("transactions")
        .select("*")
        .in("shift_id", shiftIds)
        .order("created_at", { ascending: order === "asc" });
      if (type !== ALL) query = query.eq("transaction_type", type);
      if (category === "Upgrade") {
        query = query.eq("description", UPGRADE_DESCRIPTION_MARKER);
      } else if (category === "Renovação") {
        query = query
          .eq("category", category)
          .or(`description.is.null,description.neq.${UPGRADE_DESCRIPTION_MARKER}`);
      } else if (category !== ALL) {
        query = query.eq("category", category);
      }
      if (paymentMethod !== ALL) query = query.eq("payment_method", paymentMethod);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as TransactionRow[];
    },
  });

  const transactionsByShift = new Map<string, TransactionRow[]>();
  for (const t of shiftTransactions) {
    const list = transactionsByShift.get(t.shift_id) ?? [];
    list.push(t);
    transactionsByShift.set(t.shift_id, list);
  }
  const shiftBlocks = shiftRows
    .map((shift) => ({ shift, transactions: transactionsByShift.get(shift.id) ?? [] }))
    .filter((block) => block.shift.status === "open" || block.transactions.length > 0);

  const footerCount = viewMode === "shift" ? shiftCount : count;
  const footerPage = viewMode === "shift" ? shiftPage : page;
  const footerPageSize = viewMode === "shift" ? SHIFT_PAGE_SIZE : PAGE_SIZE;
  const setFooterPage = viewMode === "shift" ? setShiftPage : setPage;

  // Busca TODOS os lançamentos que batem com os filtros atuais (não só a página
  // visível), paginando no banco. Assim a exportação cobre o dia inteiro.
  async function fetchAllForExport(): Promise<TransactionRow[]> {
    const EXPORT_PAGE = 1000;
    const all: TransactionRow[] = [];
    for (let from = 0; ; from += EXPORT_PAGE) {
      let query = supabase
        .from("transactions")
        .select("*")
        .order("created_at", { ascending: order === "asc" })
        .range(from, from + EXPORT_PAGE - 1);
      if (unitId !== ALL) query = query.eq("unit_id", unitId);
      if (day) {
        const { inicio, fim } = intervaloManausUtc(day, day);
        query = query.gte("created_at", inicio).lte("created_at", fim);
      }
      if (type !== ALL) query = query.eq("transaction_type", type);
      if (category === "Upgrade") {
        query = query.eq("description", UPGRADE_DESCRIPTION_MARKER);
      } else if (category === "Renovação") {
        query = query
          .eq("category", category)
          .or(`description.is.null,description.neq.${UPGRADE_DESCRIPTION_MARKER}`);
      } else if (category !== ALL) {
        query = query.eq("category", category);
      }
      if (paymentMethod !== ALL) query = query.eq("payment_method", paymentMethod);
      const { data, error } = await query;
      if (error) throw error;
      const pageRows = (data ?? []) as TransactionRow[];
      all.push(...pageRows);
      if (pageRows.length < EXPORT_PAGE) break;
    }
    return all;
  }

  async function handleExport() {
    setExporting(true);
    try {
      const exportRows = await fetchAllForExport();
      if (exportRows.length === 0) {
        toast.info("Nenhum lançamento para exportar com os filtros atuais.");
        return;
      }
      const csv = toCSV(
        [
          "Data",
          "Unidade",
          "Tipo",
          "Categoria",
          "Cliente",
          "Pagamento",
          "Valor",
          "Descrição",
          "Registrado por",
          "Comprovante",
        ],
        exportRows.map((t) => [
          new Date(t.created_at).toLocaleString("pt-BR"),
          references?.unitNames[t.unit_id] ?? "",
          t.transaction_type === "income"
            ? "Entrada"
            : t.category === "Sangria"
              ? "Sangria (cofre)"
              : "Despesa",
          t.category === "Despesa"
            ? `Despesa · ${splitExpenseDescription(t.description).category}`
            : displayedIncomeCategory(t.category, t.description),
          t.client_name ?? "",
          t.payment_method ?? "",
          Number(t.amount).toFixed(2).replace(".", ","),
          t.description === UPGRADE_DESCRIPTION_MARKER
            ? ""
            : t.category === "Despesa"
              ? splitExpenseDescription(t.description).text
              : (t.description ?? ""),
          references?.names[t.user_id] ?? "",
          t.photo_url ? "Sim" : "Não",
        ]),
      );
      downloadCSV(`lancamentos-${day || hojeManaus()}.csv`, csv);
    } catch (error) {
      toast.error("Erro ao exportar lançamentos", { description: friendlyError(error) });
    } finally {
      setExporting(false);
    }
  }

  function renderTransactionRow(t: TransactionRow) {
    const expenseParts =
      t.category === "Despesa" && !t.reverses_transaction_id
        ? splitExpenseDescription(t.description)
        : null;
    const displayedCategory = expenseParts
      ? `Despesa · ${expenseParts.category}`
      : displayedIncomeCategory(t.category, t.description);
    const income = t.transaction_type === "income";
    const safeDrop = t.category === "Sangria";
    const receiptRequired = t.payment_method === "Pix" || !income;
    const isReversal = Boolean(t.reverses_transaction_id);
    const wasReversed = Boolean(t.reversed_at);
    return (
      <li key={t.id} className="flex items-start gap-3 py-4">
        <ReceiptThumb
          path={t.photo_url}
          alt={`Comprovante · ${displayedCategory} · ${formatBRL(t.amount)}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 truncate font-medium">
              {safeDrop ? (
                <span className="shrink-0 rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-warning">
                  Sangria · Cofre
                </span>
              ) : null}
              {isReversal || wasReversed ? (
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {isReversal ? "Estorno" : "Estornado"}
                </span>
              ) : null}
              <span className="truncate">
                {displayedCategory}
                {t.client_name ? ` · ${t.client_name}` : ""}
              </span>
            </p>
            <span
              className={`shrink-0 font-semibold ${income ? "text-primary" : safeDrop ? "text-warning" : "text-destructive"}`}
            >
              {income ? "+" : "-"}
              {formatBRL(t.amount)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {references?.unitNames[t.unit_id] ?? "Unidade"} ·{" "}
            {t.payment_method ?? (safeDrop ? "Transferência para o cofre" : "Despesa")} ·{" "}
            {references?.names[t.user_id] ?? "Usuário"} ·{" "}
            {new Date(t.created_at).toLocaleString("pt-BR")}
          </p>
          {t.description && t.description !== UPGRADE_DESCRIPTION_MARKER ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {expenseParts ? expenseParts.text : t.description}
            </p>
          ) : null}
          {!t.photo_url && receiptRequired ? (
            <p className="mt-1 text-xs font-semibold text-destructive">Sem comprovante</p>
          ) : null}
          {safeDrop && wasReversed && !isReversal && sessionProfile?.role === "auditor" ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setRelaunching(true);
                  setEditingSangria(t);
                  setEditAmount("");
                  setEditReason("");
                }}
              >
                Relançar com valor correto
              </Button>
            </div>
          ) : null}
          {!isReversal && !wasReversed ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {safeDrop && sessionProfile?.role === "auditor" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setRelaunching(false);
                    setEditingSangria(t);
                    setEditAmount(Number(t.amount).toFixed(2));
                    setEditReason("");
                  }}
                >
                  Editar sangria
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => setPendingReversal(t)}>
                <Undo2 className="size-4" /> Estornar erro
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  setDeleteTarget({
                    kind: "transaction",
                    id: t.id,
                    label: `${displayedCategory}${t.client_name ? ` · ${t.client_name}` : ""}`,
                    amount: t.amount,
                    createdAt: t.created_at,
                  })
                }
              >
                Excluir definitivamente
              </Button>
            </div>
          ) : null}
        </div>
      </li>
    );
  }

  if (
    isLoading ||
    !references ||
    (viewMode === "shift" && (isLoadingShifts || isLoadingShiftTransactions))
  ) {
    return (
      <section className="surface-panel flex justify-center p-5">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </section>
    );
  }

  return (
    <section className="surface-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg">Feed de lançamentos e provas</h2>
        <Button size="sm" variant="secondary" onClick={handleExport} disabled={exporting}>
          {exporting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          {day ? "Exportar dia (CSV)" : "Exportar tudo (CSV)"}
        </Button>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
        <div className="flex items-center gap-1">
          <Input
            type="date"
            aria-label="Filtrar por dia"
            value={day}
            max={hojeManaus()}
            onChange={(e) => setDay(e.target.value)}
            className="flex-1"
          />
          {day ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDay("")}
              aria-label="Limpar filtro de dia"
            >
              Limpar
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDay(hojeManaus())}
              aria-label="Filtrar pelo dia de hoje"
            >
              Hoje
            </Button>
          )}
        </div>

        <Select value={unitId} onValueChange={setUnitId}>
          <SelectTrigger aria-label="Filtrar por unidade">
            <SelectValue placeholder="Unidade" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as unidades</SelectItem>
            {references.units.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={type} onValueChange={setType}>
          <SelectTrigger aria-label="Filtrar por tipo">
            <SelectValue placeholder="Tipo" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Entradas e despesas</SelectItem>
            <SelectItem value="income">Somente entradas</SelectItem>
            <SelectItem value="expense">Somente saídas</SelectItem>
          </SelectContent>
        </Select>

        <Select value={category} onValueChange={(value) => setCategory(value as CategoryFilter)}>
          <SelectTrigger aria-label="Filtrar por categoria">
            <SelectValue placeholder="Categoria" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as categorias</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={paymentMethod}
          onValueChange={(value) => setPaymentMethod(value as PaymentFilter)}
        >
          <SelectTrigger aria-label="Filtrar por modalidade de pagamento">
            <SelectValue placeholder="Modalidade" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas as modalidades</SelectItem>
            {PAYMENT_METHODS.map((method) => (
              <SelectItem key={method} value={method}>
                {method}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={order} onValueChange={(v) => setOrder(v as "desc" | "asc")}>
          <SelectTrigger aria-label="Ordenar por data">
            <SelectValue placeholder="Ordenar" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="desc">Mais recentes primeiro</SelectItem>
            <SelectItem value="asc">Mais antigos primeiro</SelectItem>
          </SelectContent>
        </Select>

        <Select value={viewMode} onValueChange={(v) => setViewMode(v as "shift" | "list")}>
          <SelectTrigger aria-label="Modo de visualização">
            <SelectValue placeholder="Visualização" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="shift">Por turno</SelectItem>
            <SelectItem value="list">Lista simples</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {openings.length > 0 ? (
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold">Aberturas de caixa ativas</h3>
          {openings.map((opening) => (
            <div
              key={opening.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-card p-3"
            >
              <div>
                <p className="font-medium">
                  Abertura · {references.unitNames[opening.unit_id] ?? "Unidade"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(opening.opened_at).toLocaleString("pt-BR")} · Valor contado{" "}
                  {formatBRL(opening.actual_opening_total)}
                </p>
              </div>
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  setOpeningToCorrect({
                    id: opening.id,
                    unitId: opening.unit_id,
                    total: opening.actual_opening_total,
                    openedAt: opening.opened_at,
                  })
                }
              >
                Corrigir abertura
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  setDeleteTarget({
                    kind: "opening",
                    id: opening.id,
                    label: `Abertura · ${references.unitNames[opening.unit_id] ?? "Unidade"}`,
                    amount: opening.actual_opening_total,
                    createdAt: opening.opened_at,
                  })
                }
              >
                Excluir abertura
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      {viewMode === "shift" ? (
        shiftBlocks.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">Nenhum turno encontrado.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {shiftBlocks.map(({ shift, transactions }) => {
              const { cashIncomeTotal, nonCashIncomeTotal, expenseTotal, pixChangeTotal } =
                auditCashSummary(transactions);
              const openingTotal = Number(shift.actual_opening_total ?? 0);
              const cashTotal = openingTotal + cashIncomeTotal + pixChangeTotal - expenseTotal;
              const isOpen = shift.status === "open";
              const durationMs = shiftDurationMs(shift.opened_at, shift.closed_at);
              const longShift = isLongShift(durationMs);
              return (
                <section
                  key={shift.id}
                  className={`rounded-lg border p-3 ${
                    isOpen && longShift
                      ? "border-destructive/60 bg-destructive/5"
                      : isOpen
                        ? "border-primary/40 bg-primary/5"
                        : "border-border/60"
                  }`}
                >
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {references.unitNames[shift.unit_id] ?? "Unidade"}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                            isOpen
                              ? "bg-primary/15 text-primary"
                              : shift.status === "disputed"
                                ? "bg-destructive/15 text-destructive"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {isOpen
                            ? "Turno aberto"
                            : shift.status === "disputed"
                              ? "Com divergência"
                              : "Fechado"}
                        </span>
                        {longShift ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                              isOpen
                                ? "bg-destructive/15 text-destructive"
                                : "bg-warning/20 text-warning"
                            }`}
                          >
                            {isOpen
                              ? `Há ${formatShiftDuration(durationMs)} sem fechar`
                              : `Ficou ${formatShiftDuration(durationMs)} aberto`}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Aberto em {new Date(shift.opened_at).toLocaleString("pt-BR")} por{" "}
                        {references.names[shift.opened_by] ?? "Usuário"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {shift.closed_at
                          ? `Fechado em ${new Date(shift.closed_at).toLocaleString("pt-BR")}${
                              shift.closed_by
                                ? ` por ${references.names[shift.closed_by] ?? "Usuário"}`
                                : ""
                            } · ${formatShiftDuration(durationMs)} de turno`
                          : `Ainda aberto · ${formatShiftDuration(durationMs)} até agora`}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Abertura {formatBRL(openingTotal)} + Dinheiro {formatBRL(cashIncomeTotal)}
                      {pixChangeTotal > 0 ? ` + Troco via Pix ${formatBRL(pixChangeTotal)}` : ""}
                      {nonCashIncomeTotal > 0
                        ? ` · Outras entradas ${formatBRL(nonCashIncomeTotal)}`
                        : ""}{" "}
                      − Saídas {formatBRL(expenseTotal)} = {formatBRL(cashTotal)}
                    </p>
                  </header>
                  {transactions.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Nenhum lançamento neste turno.
                    </p>
                  ) : (
                    <ul className="mt-2 divide-y divide-border/60">
                      {transactions.map(renderTransactionRow)}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )
      ) : rows.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">Nenhum lançamento encontrado.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border/60">{rows.map(renderTransactionRow)}</ul>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/60 pt-4">
        <p className="text-xs text-muted-foreground">
          {footerCount === 0
            ? "0 resultados"
            : `${footerPage * footerPageSize + 1}–${Math.min((footerPage + 1) * footerPageSize, footerCount)} de ${footerCount}`}
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={footerPage === 0}
            onClick={() => setFooterPage((p) => p - 1)}
          >
            <ChevronLeft className="size-4" /> Anterior
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={(footerPage + 1) * footerPageSize >= footerCount}
            onClick={() => setFooterPage((p) => p + 1)}
          >
            Próxima <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(editingSangria)}
        onOpenChange={(open) => {
          if (!open && !sangriaSaving) setEditingSangria(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{relaunching ? "Relançar sangria" : "Editar sangria"}</DialogTitle>
            <DialogDescription>
              {relaunching
                ? "Esta sangria foi estornada. Informe o valor correto para lançar uma nova sangria no mesmo turno, com o mesmo comprovante. A original e o estorno continuam no histórico, e a contagem física não muda. Se o turno já fechou, o valor esperado e a diferença serão recalculados."
                : "Corrija o valor sem estornar. O valor anterior e o motivo serão preservados. A contagem física não muda. Se o turno já fechou, o valor esperado e a diferença serão recalculados."}
            </DialogDescription>
          </DialogHeader>
          <p>
            {relaunching ? "Valor estornado" : "Valor atual"}:{" "}
            {formatBRL(editingSangria?.amount ?? 0)}
          </p>
          <Input
            aria-label="Novo valor da sangria"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="Valor correto"
            value={editAmount}
            onChange={(e) => setEditAmount(e.target.value)}
            disabled={sangriaSaving}
          />
          <Textarea
            aria-label="Motivo da edição da sangria"
            placeholder="Informe o motivo da correção"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            disabled={sangriaSaving}
          />
          <DialogFooter>
            <Button
              variant="secondary"
              disabled={sangriaSaving}
              onClick={() => setEditingSangria(null)}
            >
              Cancelar
            </Button>
            <Button
              disabled={
                sangriaSaving ||
                !Number.isFinite(Number(editAmount)) ||
                Number(editAmount) <= 0 ||
                editReason.trim().length < 5
              }
              onClick={() => {
                if (!editingSangria) return;
                const data = {
                  transactionId: editingSangria.id,
                  amount: Number(editAmount),
                  reason: editReason.trim(),
                };
                if (relaunching) relaunchMutation.mutate({ data });
                else editMutation.mutate({ data });
              }}
            >
              {sangriaSaving ? <Loader2 className="size-4 animate-spin" /> : null}
              {relaunching ? "Lançar sangria" : "Salvar correção"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(pendingReversal)}
        onOpenChange={(open) => {
          if (!open && !reverseMutation.isPending) {
            setPendingReversal(null);
            setReversalReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Estornar lançamento incorreto?</DialogTitle>
            <DialogDescription>
              O registro não será apagado: um estorno compensatório será criado para corrigir o
              caixa sem perder o histórico da auditoria.
            </DialogDescription>
          </DialogHeader>
          {pendingReversal ? (
            <div className="rounded-lg border border-border/60 bg-muted/30 p-3 text-sm">
              <p className="font-medium">
                {pendingReversal.category} · {formatBRL(pendingReversal.amount)}
              </p>
              <p className="text-xs text-muted-foreground">
                {references.unitNames[pendingReversal.unit_id] ?? "Unidade"} ·{" "}
                {new Date(pendingReversal.created_at).toLocaleString("pt-BR")}
              </p>
            </div>
          ) : null}
          <Textarea
            value={reversalReason}
            onChange={(event) => setReversalReason(event.target.value)}
            placeholder="Informe o motivo da correção"
            aria-label="Motivo do estorno"
            disabled={reverseMutation.isPending}
          />
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setPendingReversal(null)}
              disabled={reverseMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={reversalReason.trim().length < 5 || reverseMutation.isPending}
              onClick={() => {
                if (!pendingReversal) return;
                reverseMutation.mutate({ id: pendingReversal.id, reason: reversalReason.trim() });
              }}
            >
              {reverseMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Confirmar estorno
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteOpeningMutation.isPending && !masterDeleteTransaction.isPending) {
            setDeleteTarget(null);
            setDeleteReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar exclusão definitiva?</DialogTitle>
            <DialogDescription>
              Esta ação remove o registro operacional. Uma cópia completa permanecerá na auditoria.
            </DialogDescription>
          </DialogHeader>
          {deleteTarget ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <p className="font-semibold">{deleteTarget.label}</p>
              <p className="text-muted-foreground">
                {formatBRL(deleteTarget.amount)} ·{" "}
                {new Date(deleteTarget.createdAt).toLocaleString("pt-BR")}
              </p>
            </div>
          ) : null}
          <Textarea
            value={deleteReason}
            onChange={(event) => setDeleteReason(event.target.value)}
            placeholder="Informe o motivo da exclusão"
            aria-label="Motivo da exclusão definitiva"
            disabled={deleteOpeningMutation.isPending || masterDeleteTransaction.isPending}
          />
          {deleteReason.length > 0 && deleteReason.trim().length < 5 ? (
            <p className="text-xs font-semibold text-destructive">
              Informe pelo menos 5 caracteres.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteReason("");
              }}
              disabled={deleteOpeningMutation.isPending || masterDeleteTransaction.isPending}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={
                deleteReason.trim().length < 5 ||
                deleteOpeningMutation.isPending ||
                masterDeleteTransaction.isPending
              }
              onClick={() => {
                if (!deleteTarget) return;
                const payload = { id: deleteTarget.id, reason: deleteReason.trim() };
                if (deleteTarget.kind === "opening") deleteOpeningMutation.mutate(payload);
                else masterDeleteTransaction.mutate(payload);
              }}
            >
              {deleteOpeningMutation.isPending || masterDeleteTransaction.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              Excluir definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BlindCalculator
        open={Boolean(openingToCorrect)}
        onOpenChange={(open) => !open && setOpeningToCorrect(null)}
        title="Corrigir contagem de abertura"
        description={`Refaça a contagem física. O valor atual é ${formatBRL(openingToCorrect?.total ?? 0)}. Informe o motivo no campo de observações.`}
        submitLabel="Salvar correção"
        submitting={correctOpeningMutation.isPending}
        onSubmit={({ quantities, notes }) => {
          if (!openingToCorrect) return;
          if (notes.trim().length < 5) {
            toast.error("Informe o motivo da correção", {
              description: "Use pelo menos 5 caracteres no campo de observações.",
            });
            return;
          }
          correctOpeningMutation.mutate({
            shiftId: openingToCorrect.id,
            quantities,
            reason: notes.trim(),
          });
        }}
      />
    </section>
  );
}
