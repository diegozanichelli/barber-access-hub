export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      cancelled_openings: {
        Row: {
          cancelled_by: string
          counts_snapshot: NonNullable<Json>
          created_at: string
          id: string
          reason: string
          shift_snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cancelled_by: string
          counts_snapshot?: NonNullable<Json>
          created_at?: string
          id?: string
          reason: string
          shift_snapshot: NonNullable<Json>
        }
        Update: {
          cancelled_by?: string
          counts_snapshot?: NonNullable<Json>
          created_at?: string
          id?: string
          reason?: string
          shift_snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      cash_count_attempts: {
        Row: {
          count_type: string
          counted_by: string
          counted_total: number
          created_at: string
          expected_total: number | null
          id: string
          matched: boolean
          quantities: NonNullable<Json>
          shift_id: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          count_type: string
          counted_by: string
          counted_total: number
          created_at?: string
          expected_total?: number | null
          id?: string
          matched: boolean
          quantities: NonNullable<Json>
          shift_id?: string | null
          unit_id: string
        }
        Update: {
          count_type?: string
          counted_by?: string
          counted_total?: number
          created_at?: string
          expected_total?: number | null
          id?: string
          matched?: boolean
          quantities?: NonNullable<Json>
          shift_id?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_count_attempts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_count_attempts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_counts: {
        Row: {
          coins_005: number
          coins_010: number
          coins_025: number
          coins_050: number
          coins_1: number
          count_type: string
          counted_by: string
          created_at: string
          id: string
          notes: string | null
          notes_10: number
          notes_100: number
          notes_2: number
          notes_20: number
          notes_200: number
          notes_5: number
          notes_50: number
          shift_id: string
          total_calculated: number
        }
        ComputedFields: never
        Insert: {
          coins_005?: number
          coins_010?: number
          coins_025?: number
          coins_050?: number
          coins_1?: number
          count_type: string
          counted_by: string
          created_at?: string
          id?: string
          notes?: string | null
          notes_10?: number
          notes_100?: number
          notes_2?: number
          notes_20?: number
          notes_200?: number
          notes_5?: number
          notes_50?: number
          shift_id: string
          total_calculated?: number
        }
        Update: {
          coins_005?: number
          coins_010?: number
          coins_025?: number
          coins_050?: number
          coins_1?: number
          count_type?: string
          counted_by?: string
          created_at?: string
          id?: string
          notes?: string | null
          notes_10?: number
          notes_100?: number
          notes_2?: number
          notes_20?: number
          notes_200?: number
          notes_5?: number
          notes_50?: number
          shift_id?: string
          total_calculated?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_counts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      deleted_transactions: {
        Row: {
          created_at: string
          deleted_by: string
          id: string
          reason: string
          transaction_snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_by: string
          id?: string
          reason: string
          transaction_snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string
          deleted_by?: string
          id?: string
          reason?: string
          transaction_snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      off_shift_movements: {
        Row: {
          amount: number
          category: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string
          id: string
          occurred_on: string
          photo_url: string | null
          reported_by: string
          shift_id: string
          status: string
          transaction_id: string | null
          transaction_type: string
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description: string
          id?: string
          occurred_on: string
          photo_url?: string | null
          reported_by: string
          shift_id: string
          status?: string
          transaction_id?: string | null
          transaction_type: string
          unit_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string
          id?: string
          occurred_on?: string
          photo_url?: string | null
          reported_by?: string
          shift_id?: string
          status?: string
          transaction_id?: string | null
          transaction_type?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "off_shift_movements_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "off_shift_movements_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "off_shift_movements_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_deposits: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          note: string | null
          partner_id: string
          photo_url: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          id?: string
          note?: string | null
          partner_id: string
          photo_url?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          note?: string | null
          partner_id?: string
          photo_url?: string | null
        }
        Relationships: []
      }
      partner_withdrawals: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          dispute_notified_at: string | null
          id: string
          note: string | null
          partner_id: string
          photo_url: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          shift_id: string
          source: string
          status: Database["public"]["Enums"]["withdrawal_status"]
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          dispute_notified_at?: string | null
          id?: string
          note?: string | null
          partner_id: string
          photo_url?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          shift_id: string
          source?: string
          status?: Database["public"]["Enums"]["withdrawal_status"]
          unit_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          dispute_notified_at?: string | null
          id?: string
          note?: string | null
          partner_id?: string
          photo_url?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          shift_id?: string
          source?: string
          status?: Database["public"]["Enums"]["withdrawal_status"]
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_withdrawals_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_withdrawals_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          full_name: string
          id: string
          requested_role: Database["public"]["Enums"]["app_role"] | null
          status: Database["public"]["Enums"]["approval_status"]
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          full_name?: string
          id: string
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status?: Database["public"]["Enums"]["approval_status"]
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          full_name?: string
          id?: string
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status?: Database["public"]["Enums"]["approval_status"]
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      shift_investigations: {
        Row: {
          attempts: number
          completed_at: string | null
          created_at: string
          error: string | null
          facts: Json | null
          id: string
          origin: string
          report: Json | null
          requested_by: string | null
          risk: string | null
          shift_id: string
          stage: string
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          error?: string | null
          facts?: Json | null
          id?: string
          origin: string
          report?: Json | null
          requested_by?: string | null
          risk?: string | null
          shift_id: string
          stage: string
          started_at?: string
          status?: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          error?: string | null
          facts?: Json | null
          id?: string
          origin?: string
          report?: Json | null
          requested_by?: string | null
          risk?: string | null
          shift_id?: string
          stage?: string
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_investigations_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_verdicts: {
        Row: {
          ai_result: string
          cause: string
          decided_at: string
          decided_by: string
          investigation_id: string | null
          note: string
          shift_id: string
        }
        ComputedFields: never
        Insert: {
          ai_result: string
          cause: string
          decided_at?: string
          decided_by: string
          investigation_id?: string | null
          note: string
          shift_id: string
        }
        Update: {
          ai_result?: string
          cause?: string
          decided_at?: string
          decided_by?: string
          investigation_id?: string | null
          note?: string
          shift_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_verdicts_investigation_id_fkey"
            columns: ["investigation_id"]
            isOneToOne: false
            referencedRelation: "shift_investigations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_verdicts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: true
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          actual_opening_total: number
          closed_at: string | null
          closed_by: string | null
          closing_total: number | null
          created_at: string
          dispute_notified_at: string | null
          expected_closing_total: number | null
          expected_opening_total: number
          id: string
          opened_at: string
          opened_by: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_opening_total?: number
          closed_at?: string | null
          closed_by?: string | null
          closing_total?: number | null
          created_at?: string
          dispute_notified_at?: string | null
          expected_closing_total?: number | null
          expected_opening_total?: number
          id?: string
          opened_at?: string
          opened_by: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          actual_opening_total?: number
          closed_at?: string | null
          closed_by?: string | null
          closing_total?: number | null
          created_at?: string
          dispute_notified_at?: string | null
          expected_closing_total?: number | null
          expected_opening_total?: number
          id?: string
          opened_at?: string
          opened_by?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_change_requests: {
        Row: {
          action: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          proposed_amount: number | null
          proposed_description: string | null
          reason: string
          requested_by: string
          status: string
          transaction_id: string
          transaction_snapshot: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          proposed_amount?: number | null
          proposed_description?: string | null
          reason: string
          requested_by: string
          status?: string
          transaction_id: string
          transaction_snapshot: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          action?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          proposed_amount?: number | null
          proposed_description?: string | null
          reason?: string
          requested_by?: string
          status?: string
          transaction_id?: string
          transaction_snapshot?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_change_requests_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          category: Database["public"]["Enums"]["transaction_category"]
          client_name: string | null
          created_at: string
          description: string | null
          id: string
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          photo_url: string | null
          pix_reviewed_at: string | null
          pix_reviewed_by: string | null
          pix_status: string | null
          reversed_at: string | null
          reversed_by: string | null
          reverses_transaction_id: string | null
          shift_id: string
          transaction_type: string
          unit_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: Database["public"]["Enums"]["transaction_category"]
          client_name?: string | null
          created_at?: string
          description?: string | null
          id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          photo_url?: string | null
          pix_reviewed_at?: string | null
          pix_reviewed_by?: string | null
          pix_status?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reverses_transaction_id?: string | null
          shift_id: string
          transaction_type: string
          unit_id: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: Database["public"]["Enums"]["transaction_category"]
          client_name?: string | null
          created_at?: string
          description?: string | null
          id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          photo_url?: string | null
          pix_reviewed_at?: string | null
          pix_reviewed_by?: string | null
          pix_status?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reverses_transaction_id?: string | null
          shift_id?: string
          transaction_type?: string
          unit_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_reverses_transaction_id_fkey"
            columns: ["reverses_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cash_total: { Args: { _q: Json }; Returns: number }
      check_shift_cash_count: {
        Args: { _quantities: Json; _shift_id: string }
        Returns: boolean
      }
      close_shift: {
        Args: { _notes?: string; _quantities: Json; _shift_id: string }
        Returns: Json
      }
      create_partner_deposit: {
        Args: {
          _amount: number
          _note?: string
          _partner_id: string
          _photo_url?: string
        }
        Returns: string
      }
      create_partner_withdrawal: {
        Args: {
          _amount: number
          _note?: string
          _partner_id: string
          _photo_url?: string
          _shift_id: string
          _source?: string
        }
        Returns: string
      }
      current_unit_id: { Args: Record<PropertyKey, never>; Returns: string }
      decide_off_shift_movement: {
        Args: { _approve: boolean; _movement_id: string; _note?: string }
        Returns: undefined
      }
      decide_transaction_change_request: {
        Args: { _approve: boolean; _request_id: string }
        Returns: undefined
      }
      delete_empty_open_shift: {
        Args: { _reason: string; _shift_id: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      list_partners: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
          unit_id: string
        }[]
      }
      list_transaction_change_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          proposed_amount: number | null
          proposed_description: string | null
          reason: string
          requested_by: string
          status: string
          transaction_id: string
          transaction_snapshot: NonNullable<Json>
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "transaction_change_requests"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      master_delete_transaction: {
        Args: { _reason: string; _transaction_id: string }
        Returns: undefined
      }
      open_shift: {
        Args: { _notes?: string; _quantities: Json; _unit_id: string }
        Returns: string
      }
      partner_cash_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          held: number
          partner_id: string
          waiting: number
        }[]
      }
      receive_handover: {
        Args: { _notes?: string; _pending_shift_id: string; _quantities: Json }
        Returns: Json
      }
      receive_handover_with_movements: {
        Args: {
          _movements: Json
          _notes: string
          _pending_shift_id: string
          _quantities: Json
        }
        Returns: Json
      }
      relaunch_safe_drop: {
        Args: { _amount: number; _reason: string; _transaction_id: string }
        Returns: string
      }
      request_transaction_change: {
        Args: {
          _action: string
          _proposed_amount?: number
          _proposed_description?: string
          _reason: string
          _transaction_id: string
        }
        Returns: string
      }
      resolve_shift_dispute: {
        Args: { _note: string; _shift_id: string }
        Returns: undefined
      }
      resolve_withdrawal_dispute: {
        Args: { _note: string; _withdrawal_id: string }
        Returns: undefined
      }
      respond_partner_withdrawal: {
        Args: { _decision: string; _withdrawal_id: string }
        Returns: Database["public"]["Enums"]["withdrawal_status"]
      }
      reverse_transaction: {
        Args: { _reason: string; _transaction_id: string }
        Returns: string
      }
      review_pix_transaction: {
        Args: { _transaction_id: string }
        Returns: undefined
      }
      shift_expected_cash: { Args: { _shift_id: string }; Returns: number }
      unit_expected_opening_total: {
        Args: { _unit_id: string }
        Returns: number
      }
      unit_expected_opening_total_v2: {
        Args: { _unit_id: string }
        Returns: number
      }
      unit_safe_balance: { Args: { _unit_id: string }; Returns: number }
    }
    Enums: {
      app_role: "atendente" | "supervisor" | "socio" | "auditor"
      approval_status: "pending" | "approved" | "rejected"
      payment_method: "Pix" | "Crédito" | "Débito" | "Dinheiro" | "Cellcoins"
      transaction_category:
        | "Bebida"
        | "Assinatura Nova"
        | "Renovação"
        | "Despesa"
        | "Sangria"
        | "Upgrade"
        | "Serviços"
        | "Produtos"
        | "Troco"
      withdrawal_status: "pending" | "approved" | "disputed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["atendente", "supervisor", "socio", "auditor"],
      approval_status: ["pending", "approved", "rejected"],
      payment_method: ["Pix", "Crédito", "Débito", "Dinheiro", "Cellcoins"],
      transaction_category: [
        "Bebida",
        "Assinatura Nova",
        "Renovação",
        "Despesa",
        "Sangria",
        "Upgrade",
        "Serviços",
        "Produtos",
        "Troco",
      ],
      withdrawal_status: ["pending", "approved", "disputed"],
    },
  },
} as const
