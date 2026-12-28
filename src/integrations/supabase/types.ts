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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      ks3_subscription_plans: {
        Row: { active: boolean; billing_period_months: number; code: string; created_at: string; currency: string; id: string; audience: "school" | "parent"; name: string; price_minor: number }
        Insert: { active?: boolean; billing_period_months?: number; code: string; created_at?: string; currency?: string; id?: string; audience: "school" | "parent"; name: string; price_minor?: number }
        Update: { active?: boolean; billing_period_months?: number; code?: string; created_at?: string; currency?: string; id?: string; audience?: "school" | "parent"; name?: string; price_minor?: number }
        Relationships: []
      }
      ks3_subscriptions: {
        Row: { cancel_at_period_end: boolean; created_at: string; current_period_end: string; current_period_start: string; id: string; parent_user_id: string | null; plan_id: string; provider: "mock" | "flexmobile"; provider_customer_ref: string | null; provider_subscription_ref: string | null; school_id: string | null; school_subscriber_user_id: string | null; status: "trial" | "active" | "past_due" | "cancelled" | "expired"; updated_at: string }
        Insert: { cancel_at_period_end?: boolean; created_at?: string; current_period_end: string; current_period_start?: string; id?: string; parent_user_id?: string | null; plan_id: string; provider?: "mock" | "flexmobile"; provider_customer_ref?: string | null; provider_subscription_ref?: string | null; school_id?: string | null; school_subscriber_user_id?: string | null; status?: "trial" | "active" | "past_due" | "cancelled" | "expired"; updated_at?: string }
        Update: { cancel_at_period_end?: boolean; created_at?: string; current_period_end?: string; current_period_start?: string; id?: string; parent_user_id?: string | null; plan_id?: string; provider?: "mock" | "flexmobile"; provider_customer_ref?: string | null; provider_subscription_ref?: string | null; school_id?: string | null; school_subscriber_user_id?: string | null; status?: "trial" | "active" | "past_due" | "cancelled" | "expired"; updated_at?: string }
        Relationships: []
      }
      ks3_quota_definitions: {
        Row: { active: boolean; audience: "school" | "parent"; code: string; free_limit: number | null; id: string; period: "lifetime" | "month" | "quarter" | "school_year"; updated_at: string }
        Insert: { active?: boolean; audience: "school" | "parent"; code: string; free_limit?: number | null; id?: string; period?: "lifetime" | "month" | "quarter" | "school_year"; updated_at?: string }
        Update: { active?: boolean; audience?: "school" | "parent"; code?: string; free_limit?: number | null; id?: string; period?: "lifetime" | "month" | "quarter" | "school_year"; updated_at?: string }
        Relationships: []
      }
      ks3_quota_usage: {
        Row: { id: string; parent_user_id: string | null; period_end: string; period_start: string; quota_id: string; school_id: string | null; school_subscriber_user_id: string | null; updated_at: string; used: number }
        Insert: { id?: string; parent_user_id?: string | null; period_end: string; period_start: string; quota_id: string; school_id?: string | null; school_subscriber_user_id?: string | null; updated_at?: string; used?: number }
        Update: { id?: string; parent_user_id?: string | null; period_end?: string; period_start?: string; quota_id?: string; school_id?: string | null; school_subscriber_user_id?: string | null; updated_at?: string; used?: number }
        Relationships: []
      }
      ks3_flexmobile_transactions: {
        Row: { amount_minor: number; created_at: string; currency: string; id: string; idempotency_key: string; processed_at: string | null; provider: "mock" | "flexmobile"; provider_event_id: string | null; signature_verified: boolean; status: "pending" | "succeeded" | "failed" | "refunded"; subscription_id: string }
        Insert: { amount_minor: number; created_at?: string; currency: string; id?: string; idempotency_key: string; processed_at?: string | null; provider?: "mock" | "flexmobile"; provider_event_id?: string | null; signature_verified?: boolean; status: "pending" | "succeeded" | "failed" | "refunded"; subscription_id: string }
        Update: { amount_minor?: number; created_at?: string; currency?: string; id?: string; idempotency_key?: string; processed_at?: string | null; provider?: "mock" | "flexmobile"; provider_event_id?: string | null; signature_verified?: boolean; status?: "pending" | "succeeded" | "failed" | "refunded"; subscription_id?: string }
        Relationships: []
      }
      ks3_flexmobile_webhook_receipts: {
        Row: { id: string; payload_hash: string; processed_at: string | null; provider: "mock" | "flexmobile"; provider_event_id: string; received_at: string; result: "received" | "processed" | "rejected" }
        Insert: { id?: string; payload_hash: string; processed_at?: string | null; provider: "mock" | "flexmobile"; provider_event_id: string; received_at?: string; result?: "received" | "processed" | "rejected" }
        Update: { id?: string; payload_hash?: string; processed_at?: string | null; provider?: "mock" | "flexmobile"; provider_event_id?: string; received_at?: string; result?: "received" | "processed" | "rejected" }
        Relationships: []
      }
      etablissements: {
        Row: {
          actif: boolean
          annee_scolaire: string
          created_at: string
          id: string
          nom: string
          taux_date: string
          taux_usd_cdf: number
          updated_at: string
          ville: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          annee_scolaire?: string
          created_at?: string
          id?: string
          nom: string
          taux_date?: string
          taux_usd_cdf?: number
          updated_at?: string
          ville?: string
        }
        Update: {
          actif?: boolean
          annee_scolaire?: string
          created_at?: string
          id?: string
          nom?: string
          taux_date?: string
          taux_usd_cdf?: number
          updated_at?: string
          ville?: string
        }
        Relationships: []
      }
      journal: {
        Row: {
          action: string
          apres: Json | null
          auteur_id: string | null
          auteur_nom: string
          avant: Json | null
          cible: string | null
          created_at: string
          etablissement_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          apres?: Json | null
          auteur_id?: string | null
          auteur_nom: string
          avant?: Json | null
          cible?: string | null
          created_at?: string
          etablissement_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          apres?: Json | null
          auteur_id?: string | null
          auteur_nom?: string
          avant?: Json | null
          cible?: string | null
          created_at?: string
          etablissement_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_etablissement_id_fkey"
            columns: ["etablissement_id"]
            isOneToOne: false
            referencedRelation: "etablissements"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          actif: boolean
          created_at: string
          doit_changer_mdp: boolean
          id: string
          nom: string
          telephone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actif?: boolean
          created_at?: string
          doit_changer_mdp?: boolean
          id: string
          nom: string
          telephone: string
          updated_at?: string
        }
        Update: {
          actif?: boolean
          created_at?: string
          doit_changer_mdp?: boolean
          id?: string
          nom?: string
          telephone?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          etablissement_id: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          etablissement_id?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          etablissement_id?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_etablissement_id_fkey"
            columns: ["etablissement_id"]
            isOneToOne: false
            referencedRelation: "etablissements"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ks3_consume_quota: {
        Args: {
          p_audience: string
          p_quota_code: string
          p_increment?: number
          p_school_id?: string | null
          p_period_start?: string
          p_period_end?: string | null
        }
        Returns: { allowed: boolean; limit_value: number | null; used_value: number }[]
      }
      current_etablissement_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "plateforme"
        | "minedu_admin"
        | "dir"
        | "direction"
        | "disc"
        | "prof"
        | "caisse"
        | "surv"
        | "parent"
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
      app_role: [
        "plateforme",
        "minedu_admin",
        "dir",
        "direction",
        "disc",
        "prof",
        "caisse",
        "surv",
        "parent",
      ],
    },
  },
} as const
