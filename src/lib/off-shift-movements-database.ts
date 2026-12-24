import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/** Contract of 0006_off_shift_movements; does not apply the pending migration. */
export type OffShiftMovementRow = {
  id: string;
  shift_id: string;
  unit_id: string;
  reported_by: string;
  transaction_type: "income" | "expense";
  category: string;
  amount: number;
  description: string;
  occurred_on: string;
  photo_url: string | null;
  status: "pending" | "approved" | "rejected";
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  transaction_id: string | null;
  created_at: string;
};

type MovementsDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      off_shift_movements: {
        Row: OffShiftMovementRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Functions: Database["public"]["Functions"] & {
      receive_handover_with_movements: {
        Args: { _pending_shift_id: string; _quantities: Json; _notes: string; _movements: Json };
        Returns: Json;
      };
      decide_off_shift_movement: {
        Args: { _movement_id: string; _approve: boolean; _note?: string };
        Returns: undefined;
      };
    };
  };
};

/** Reuses the caller's session and permissions without changing the client. */
export function movementsClient(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<MovementsDatabase>;
}
