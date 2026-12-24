import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // No servidor não há sessão salva; renderizar lá mandaria para o login quem já entrou.
  ssr: false,
  head: () => ({
    meta: [
      { title: "Autorizar conexão | Caixa Grupo Roots" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("Pedido de autorização inválido ou incompleto.");
    const { data } = await supabase.auth.getSession();
    const next = location.pathname + location.searchStr;
    if (!data.session) throw redirect({ to: "/auth", search: { next } });
    return { email: data.session.user.email ?? "" };
  },
  loader: async ({ location, context }) => {
    const authorizationId = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) throw error;
    const immediate =
      (data as { redirect_url?: string } | null)?.redirect_url ??
      (data as { redirect_to?: string } | null)?.redirect_to;
    const client = (data as { client?: { name?: string } } | null)?.client;
    if (immediate && !client) throw redirect({ href: immediate });
    return {
      clientName: client?.name ?? "um aplicativo",
      redirectUri: (data as { redirect_uri?: string } | null)?.redirect_uri ?? "",
      scope: (data as { scope?: string } | null)?.scope ?? "",
      email: context.email,
    };
  },
  component: Consent,
  errorComponent: ConsentError,
});

const SCOPE_LABELS: Record<string, string> = {
  openid: "Confirmar sua identidade",
  profile: "Ver seu perfil básico",
  email: "Ver seu e-mail",
};

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="barber-stripes h-2 w-full" />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/15">
            <Scissors className="size-7 text-primary" aria-hidden />
          </div>
        </div>
        <div className="surface-panel space-y-4 p-5">{children}</div>
      </main>
    </div>
  );
}

function ConsentError({ error }: ErrorComponentProps) {
  return (
    <Frame>
      <h1 className="text-xl font-bold">Não foi possível abrir este pedido</h1>
      <p className="text-sm text-muted-foreground">
        O pedido de conexão pode ter expirado. Volte ao assistente e tente conectar de novo.
      </p>
      <p role="alert" className="text-xs text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
    </Frame>
  );
}

function Consent() {
  const { clientName, redirectUri, scope, email } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scopes = scope.split(/\s+/).filter(Boolean);

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    const { data, error: failure } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorization_id)
      : await supabase.auth.oauth.denyAuthorization(authorization_id);
    const target =
      (data as { redirect_url?: string } | null)?.redirect_url ??
      (data as { redirect_to?: string } | null)?.redirect_to;
    if (failure || !target) {
      setBusy(null);
      setError(
        failure?.message ??
          "O servidor não informou para onde voltar. Tente conectar de novo pelo assistente.",
      );
      return;
    }
    window.location.href = target;
  }

  async function switchAccount() {
    await supabase.auth.signOut();
    window.location.reload();
  }

  return (
    <Frame>
      <h1 className="text-xl font-bold">Conectar {clientName} ao Caixa Grupo Roots</h1>
      <p className="text-sm text-muted-foreground">
        Isso permite que {clientName} consulte o caixa em seu nome, com as mesmas permissões do seu
        login.
      </p>
      <div className="rounded-lg border px-3 py-2 text-sm">
        <p className="text-xs text-muted-foreground">Conectado como</p>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <span className="truncate font-medium">{email}</span>
          <button type="button" onClick={switchAccount} className="text-xs text-primary underline">
            Trocar de conta
          </button>
        </div>
      </div>
      <ul className="space-y-1 text-sm">
        <li>• Consultar unidades, turnos e lançamentos que você já pode ver</li>
        {scopes.map((item) => (
          <li key={item}>• {SCOPE_LABELS[item] ?? `Permissão adicional solicitada: ${item}`}</li>
        ))}
      </ul>
      {redirectUri ? (
        <p className="break-all text-xs text-muted-foreground">Retorno para: {redirectUri}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        A conexão não ultrapassa as permissões do seu papel no sistema.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" disabled={busy !== null} onClick={() => decide(false)}>
          {busy === "deny" ? <Loader2 className="size-4 animate-spin" /> : null}
          Cancelar conexão
        </Button>
        <Button disabled={busy !== null} onClick={() => decide(true)}>
          {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : null}
          Autorizar
        </Button>
      </div>
    </Frame>
  );
}
