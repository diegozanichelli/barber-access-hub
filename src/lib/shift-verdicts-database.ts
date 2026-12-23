import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Verdict } from "@/lib/investigation-memory";

type VerdictRow = Verdict & { investigation_id: string | null; decided_by: string };

type VerdictDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      shift_verdicts: {
        Row: VerdictRow;
        Insert: VerdictRow;
        Update: Partial<VerdictRow>;
        Relationships: [];
      };
    };
  };
};

/** Contrato de 0005_shift_verdicts, até os tipos gerados incluírem a tabela. */
export function verdictsTable(client: SupabaseClient<Database>) {
  return (client as unknown as SupabaseClient<VerdictDatabase>).from("shift_verdicts");
}
