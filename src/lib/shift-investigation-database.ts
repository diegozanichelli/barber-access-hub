import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/** Contract of 0003_shift_investigations; does not apply the pending migration. */
type InvestigationRow = {
  id: string;
  shift_id: string;
  stage: "fechamento" | "repasse";
  origin: "auto" | "manual";
  status: "running" | "done" | "failed";
  attempts: number;
  risk: "baixo" | "medio" | "alto" | null;
  facts: Json | null;
  report: Json | null;
  error: string | null;
  requested_by: string | null;
  started_at: string;
  completed_at: string | null;
  created_at: string;
};

type InvestigationDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      shift_investigations: {
        Row: InvestigationRow;
        Insert: Pick<InvestigationRow, "shift_id" | "stage" | "origin"> &
          Partial<Omit<InvestigationRow, "shift_id" | "stage" | "origin">>;
        Update: Partial<InvestigationRow>;
        Relationships: [];
      };
    };
  };
};

/** Reuses the caller's session and permissions without changing the client. */
export function investigationTable(client: SupabaseClient<Database>) {
  return (client as unknown as SupabaseClient<InvestigationDatabase>)
    .from("shift_investigations");
}