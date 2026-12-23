import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { CountType } from "@/lib/count-attempts";

/** Contrato de 0004_cash_count_attempts, até os tipos gerados incluírem a tabela. */
type AttemptRow = {
  id: string;
  unit_id: string;
  shift_id: string | null;
  count_type: CountType;
  counted_by: string;
  quantities: Json;
  counted_total: number;
  expected_total: number | null;
  matched: boolean;
  created_at: string;
};

type AttemptDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      cash_count_attempts: {
        Row: AttemptRow;
        Insert: Omit<AttemptRow, "id" | "created_at">;
        Update: never;
        Relationships: [];
      };
    };
  };
};

export function countAttemptsTable(client: SupabaseClient<Database>) {
  return (client as unknown as SupabaseClient<AttemptDatabase>).from("cash_count_attempts");
}
