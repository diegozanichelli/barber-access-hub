import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useDiagnosesToReview } from "@/hooks/use-saved-investigations";
import { supabase } from "@/integrations/supabase/client";
import { listPendingUsers } from "@/lib/admin-users.functions";
import {
  listChangeRequestsOnServer,
  type ChangeRequestRecord,
  type ChangeRequestsResult,
} from "@/lib/change-requests.functions";
import type { PendingCounts } from "@/lib/pending-work";

// O selo da aba e as listas usam as mesmas consultas (mesma queryKey), para o
// número nunca discordar do que aparece na fila.

export type PendingPix = {
  id: string;
  unit_id: string;
  user_id: string;
  amount: number;
  category: string;
  client_name: string | null;
  description: string | null;
  photo_url: string | null;
  created_at: string;
  transaction_type: string;
};

export function usePendingPix(unitId?: string) {
  return useQuery({
    queryKey: ["pix-approvals", unitId ?? "all"],
    refetchInterval: 30_000,
    queryFn: async () => {
      let query = supabase
        .from("transactions")
        .select(
          "id, unit_id, user_id, amount, category, client_name, description, photo_url, created_at, transaction_type",
        )
        .eq("payment_method", "Pix")
        .eq("pix_status", "pending")
        .is("reversed_at", null)
        .order("created_at", { ascending: false });
      if (unitId) query = query.eq("unit_id", unitId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as PendingPix[];
    },
  });
}

export function useChangeRequests() {
  const listOnServer = useServerFn(listChangeRequestsOnServer);
  return useQuery<ChangeRequestsResult>({
    queryKey: ["transaction-change-requests"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_transaction_change_requests");
      if (error?.code === "PGRST202" || error?.message.includes("schema cache")) {
        return listOnServer();
      }
      if (error) throw error;
      return { requests: (data ?? []) as ChangeRequestRecord[], available: true };
    },
  });
}

export function usePendingUsers() {
  const fetchPending = useServerFn(listPendingUsers);
  return useQuery({
    queryKey: ["pending-users"],
    queryFn: () => fetchPending(),
    refetchInterval: 60_000,
  });
}

export function usePendingWithdrawals() {
  return useQuery({
    queryKey: ["pending-withdrawals"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("partner_withdrawals")
        .select("id, unit_id, partner_id, created_by, amount, source, note, photo_url, created_at")
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePendingCounts(): { counts: PendingCounts; failed: boolean } {
  const diagnoses = useDiagnosesToReview();
  const pix = usePendingPix();
  const requests = useChangeRequests();
  const users = usePendingUsers();
  const withdrawals = usePendingWithdrawals();
  return {
    counts: {
      diagnoses: diagnoses.data?.length ?? null,
      pix: pix.data?.length ?? null,
      requests: requests.data?.requests.filter((r) => r.status === "pending").length ?? null,
      users: users.data?.length ?? null,
      withdrawals: withdrawals.data?.length ?? null,
    },
    failed: [diagnoses, pix, requests, users, withdrawals].some((query) => query.isError),
  };
}
