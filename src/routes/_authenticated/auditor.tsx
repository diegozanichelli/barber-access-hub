import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useWebMCP } from "use-webmcp-tool";
import { AuditFeed } from "@/components/audit-feed";
import { CardReconciliation } from "@/components/card-reconciliation";
import { CountAttempts } from "@/components/count-attempts";
import { DreReport } from "@/components/dre-report";
import { EnviarCaixaBbh } from "@/components/enviar-caixa-bbh";
import { AuditorOverview } from "@/components/auditor-overview";
import { PartnerBalances } from "@/components/partner-balances";
import { PendingWork } from "@/components/pending-work";
import { ShiftHistory } from "@/components/shift-history";
import { SalesReport } from "@/components/sales-report";
import { SubscriptionReconciliation } from "@/components/subscription-reconciliation";
import { DashboardShell } from "@/components/dashboard-shell";
import { UnitManager } from "@/components/unit-manager";
import { UserManager } from "@/components/user-manager";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useInvestigationCatchUp } from "@/hooks/use-saved-investigations";
import { usePendingCounts } from "@/hooks/use-pending-work";
import { useSessionProfile } from "@/hooks/use-session-profile";
import { PENDING_KINDS, pendingBadge, pendingTotal } from "@/lib/pending-work";
import { requireDashboardRole } from "@/lib/route-guards";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

export const Route = createFileRoute("/_authenticated/auditor")({
  beforeLoad: () => requireDashboardRole("auditor"),
  head: () => ({
    meta: [
      { title: "Painel do Auditor | Caixa Grupo Roots" },
      { name: "description", content: "Gerencie usuários, papéis e unidades da rede." },
      { property: "og:title", content: "Painel do Auditor | Caixa Grupo Roots" },
      { property: "og:description", content: "Gestão de usuários e auditoria de caixa da rede." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuditorDashboard,
});

type Section = "today" | "pending" | "movement" | "finance" | "records";

const SECTIONS: { value: Section; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "pending", label: "Pendências" },
  { value: "movement", label: "Movimento" },
  { value: "finance", label: "Financeiro" },
  { value: "records", label: "Cadastros" },
];

// Quebra em linhas no celular: nenhuma visão pode ficar escondida fora da tela.
const SUB_TABS = "flex h-auto w-full flex-wrap justify-start gap-1";

function AuditorDashboard() {
  const { data: profile } = useSessionProfile();
  useInvestigationCatchUp();
  const { counts } = usePendingCounts();
  const badge = pendingBadge(counts);
  const [section, setSection] = useState<Section>("today");
  const [movement, setMovement] = useState("feed");
  const [selectedUnitId, setSelectedUnitId] = useState<string>();

  function viewUnitTransactions(unitId: string) {
    setSelectedUnitId(unitId);
    setMovement("feed");
    setSection("movement");
  }

  function viewShiftHistory() {
    setMovement("history");
    setSection("movement");
  }

  function showSection(value: unknown) {
    const target = SECTIONS.find((item) => item.value === value);
    if (!target) {
      throw new Error("Seção desconhecida; use today, pending, movement, finance ou records.");
    }
    setSection(target.value);
    return target.label;
  }

  // Ferramentas para o assistente do navegador: só leem ou trocam a aba visível.
  useWebMCP({
    name: "get_pending_counts",
    description:
      "Lê quantas pendências o Auditor tem em cada fila (diagnósticos da IA, edições, cadastros, retiradas e Pix), como no selo da aba Pendências.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    execute: () =>
      runWebMCPTool("get_pending_counts", () =>
        PENDING_KINDS.map(
          ({ kind, label }) => `${label}: ${counts[kind] ?? "ainda carregando"}`,
        ).join("\n"),
      ),
  });

  useWebMCP({
    name: "show_auditor_section",
    description:
      "Troca a aba aberta no painel do Auditor: today (Hoje), pending (Pendências), movement (Movimento), finance (Financeiro) ou records (Cadastros).",
    inputSchema: {
      type: "object",
      properties: {
        section: {
          type: "string",
          enum: ["today", "pending", "movement", "finance", "records"],
          description: "Aba a abrir.",
        },
      },
      required: ["section"],
      additionalProperties: false,
    },
    execute: ({ section: target }: { section: unknown }) =>
      runWebMCPTool("show_auditor_section", () => `Aba ${showSection(target)} aberta.`),
  });

  return (
    <DashboardShell
      eyebrow="Auditor"
      title="Bem-vindo Admin"
      subtitle={`${profile?.fullName ?? ""} · Acesso a todas as unidades`.trim()}
      wide
    >
      <Tabs
        value={section}
        onValueChange={(value) => setSection(value as Section)}
        className="space-y-4"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-between sm:justify-start">
          {SECTIONS.map(({ value, label }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="relative px-1.5 py-2 text-xs sm:px-4 sm:text-sm"
            >
              {label}
              {value === "pending" && badge ? (
                <span
                  aria-label={`${pendingTotal(counts)} pendências`}
                  className="absolute -top-2 right-0 rounded-full bg-destructive px-1.5 text-[10px] font-semibold leading-4 text-destructive-foreground sm:static sm:ml-2"
                >
                  {badge}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="today" className="space-y-4">
          <AuditorOverview
            onViewTransactions={viewUnitTransactions}
            onViewShifts={viewShiftHistory}
            onViewPending={() => setSection("pending")}
          />
        </TabsContent>

        <TabsContent value="pending">
          <PendingWork />
        </TabsContent>

        <TabsContent value="movement">
          <Tabs value={movement} onValueChange={setMovement} className="space-y-4">
            <TabsList className={SUB_TABS}>
              <TabsTrigger value="feed">Lançamentos</TabsTrigger>
              <TabsTrigger value="history">Turnos</TabsTrigger>
            </TabsList>
            <TabsContent value="feed">
              <AuditFeed {...(selectedUnitId ? { selectedUnitId } : {})} />
            </TabsContent>
            <TabsContent value="history" className="space-y-4">
              <CountAttempts />
              <ShiftHistory />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="finance">
          <Tabs defaultValue="dre" className="space-y-4">
            <TabsList className={SUB_TABS}>
              <TabsTrigger value="dre">DRE</TabsTrigger>
              <TabsTrigger value="sales">Vendas</TabsTrigger>
              <TabsTrigger value="partners">Sócios</TabsTrigger>
              <TabsTrigger value="subscriptions">Conciliar assinaturas</TabsTrigger>
              <TabsTrigger value="cards">Conciliar maquininhas</TabsTrigger>
              <TabsTrigger value="bbh">Business Hub</TabsTrigger>
            </TabsList>
            <TabsContent value="dre">
              <DreReport />
            </TabsContent>
            <TabsContent value="sales">
              <SalesReport />
            </TabsContent>
            <TabsContent value="partners">
              <PartnerBalances />
            </TabsContent>
            <TabsContent value="subscriptions">
              <SubscriptionReconciliation />
            </TabsContent>
            <TabsContent value="cards">
              <CardReconciliation />
            </TabsContent>
            <TabsContent value="bbh">
              <EnviarCaixaBbh />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="records">
          <Tabs defaultValue="users" className="space-y-4">
            <TabsList className={SUB_TABS}>
              <TabsTrigger value="users">Usuários</TabsTrigger>
              <TabsTrigger value="units">Unidades</TabsTrigger>
            </TabsList>
            <TabsContent value="users">
              <UserManager />
            </TabsContent>
            <TabsContent value="units">
              <UnitManager />
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
    </DashboardShell>
  );
}
