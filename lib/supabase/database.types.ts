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
      imports: {
        Row: {
          created_at: string
          duplicate_count: number
          file_name: string
          id: string
          imported_count: number
          invalid_count: number
          list_id: string | null
          owner_id: string
          skipped_rows: NonNullable<Json>
          total_rows: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duplicate_count?: number
          file_name: string
          id?: string
          imported_count?: number
          invalid_count?: number
          list_id?: string | null
          owner_id: string
          skipped_rows?: NonNullable<Json>
          total_rows: number
        }
        Update: {
          created_at?: string
          duplicate_count?: number
          file_name?: string
          id?: string
          imported_count?: number
          invalid_count?: number
          list_id?: string | null
          owner_id?: string
          skipped_rows?: NonNullable<Json>
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "imports_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "list_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imports_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imports_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string
          last_sent_at: string
          revoked_at: string | null
          status: Database["public"]["Enums"]["invite_status"]
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string
          last_sent_at?: string
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["invite_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          last_sent_at?: string
          revoked_at?: string | null
          status?: Database["public"]["Enums"]["invite_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          agreed_price: number | null
          booking_url: string | null
          call_count: number
          callback_at: string | null
          city: string | null
          company: string
          country: string | null
          created_at: string
          demo_channel: Database["public"]["Enums"]["demo_channel"] | null
          demo_contact: string | null
          demo_link: string | null
          demo_note: string | null
          demo_sent_at: string | null
          email: string | null
          facebook_url: string | null
          follow_up_at: string | null
          google_rating: number | null
          google_reviews: number | null
          google_url: string | null
          id: string
          instagram_url: string | null
          last_call_at: string | null
          last_call_status: Database["public"]["Enums"]["lead_status"] | null
          list_id: string
          lost_reason: Database["public"]["Enums"]["lost_reason"] | null
          notes: string | null
          owner_id: string
          owner_name: string | null
          pending_transfer_id: string | null
          phone: string | null
          phone_normalized: string | null
          place_id: string | null
          search_key: string
          status: Database["public"]["Enums"]["lead_status"]
          status_changed_at: string | null
          type: string | null
          updated_at: string
          website_domain: string | null
          website_kind: Database["public"]["Enums"]["website_kind"]
          website_url: string | null
          working_hours: Json | null
        }
        ComputedFields: never
        Insert: {
          agreed_price?: number | null
          booking_url?: string | null
          call_count?: number
          callback_at?: string | null
          city?: string | null
          company: string
          country?: string | null
          created_at?: string
          demo_channel?: Database["public"]["Enums"]["demo_channel"] | null
          demo_contact?: string | null
          demo_link?: string | null
          demo_note?: string | null
          demo_sent_at?: string | null
          email?: string | null
          facebook_url?: string | null
          follow_up_at?: string | null
          google_rating?: number | null
          google_reviews?: number | null
          google_url?: string | null
          id?: string
          instagram_url?: string | null
          last_call_at?: string | null
          last_call_status?: Database["public"]["Enums"]["lead_status"] | null
          list_id: string
          lost_reason?: Database["public"]["Enums"]["lost_reason"] | null
          notes?: string | null
          owner_id: string
          owner_name?: string | null
          pending_transfer_id?: string | null
          phone?: string | null
          phone_normalized?: string | null
          place_id?: string | null
          search_key?: never
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string | null
          type?: string | null
          updated_at?: string
          website_domain?: string | null
          website_kind?: Database["public"]["Enums"]["website_kind"]
          website_url?: string | null
          working_hours?: Json | null
        }
        Update: {
          agreed_price?: number | null
          booking_url?: string | null
          call_count?: number
          callback_at?: string | null
          city?: string | null
          company?: string
          country?: string | null
          created_at?: string
          demo_channel?: Database["public"]["Enums"]["demo_channel"] | null
          demo_contact?: string | null
          demo_link?: string | null
          demo_note?: string | null
          demo_sent_at?: string | null
          email?: string | null
          facebook_url?: string | null
          follow_up_at?: string | null
          google_rating?: number | null
          google_reviews?: number | null
          google_url?: string | null
          id?: string
          instagram_url?: string | null
          last_call_at?: string | null
          last_call_status?: Database["public"]["Enums"]["lead_status"] | null
          list_id?: string
          lost_reason?: Database["public"]["Enums"]["lost_reason"] | null
          notes?: string | null
          owner_id?: string
          owner_name?: string | null
          pending_transfer_id?: string | null
          phone?: string | null
          phone_normalized?: string | null
          place_id?: string | null
          search_key?: never
          status?: Database["public"]["Enums"]["lead_status"]
          status_changed_at?: string | null
          type?: string | null
          updated_at?: string
          website_domain?: string | null
          website_kind?: Database["public"]["Enums"]["website_kind"]
          website_url?: string | null
          working_hours?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "list_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lists: {
        Row: {
          created_at: string
          id: string
          name: string
          note: string | null
          owner_id: string
          sent_by: string | null
          source: Database["public"]["Enums"]["list_source"]
          transfer_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          note?: string | null
          owner_id?: string
          sent_by?: string | null
          source?: Database["public"]["Enums"]["list_source"]
          transfer_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          owner_id?: string
          sent_by?: string | null
          source?: Database["public"]["Enums"]["list_source"]
          transfer_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lists_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lists_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          audit_daily_limit: number
          created_at: string
          deactivated_at: string | null
          id: string
          is_active: boolean
          last_morning_email_on: string | null
          morning_email_enabled: boolean
          ranking_check_allowed: boolean
          report_language: Database["public"]["Enums"]["report_language"]
          role: Database["public"]["Enums"]["user_role"]
          timezone: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          audit_daily_limit?: number
          created_at?: string
          deactivated_at?: string | null
          id: string
          is_active?: boolean
          last_morning_email_on?: string | null
          morning_email_enabled?: boolean
          ranking_check_allowed?: boolean
          report_language?: Database["public"]["Enums"]["report_language"]
          role?: Database["public"]["Enums"]["user_role"]
          timezone?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          audit_daily_limit?: number
          created_at?: string
          deactivated_at?: string | null
          id?: string
          is_active?: boolean
          last_morning_email_on?: string | null
          morning_email_enabled?: boolean
          ranking_check_allowed?: boolean
          report_language?: Database["public"]["Enums"]["report_language"]
          role?: Database["public"]["Enums"]["user_role"]
          timezone?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      status_changes: {
        Row: {
          actor_id: string
          company: string
          created_at: string
          from_status: Database["public"]["Enums"]["lead_status"]
          id: number
          is_dial: boolean
          lead_id: string | null
          lost_reason: Database["public"]["Enums"]["lost_reason"] | null
          previous: NonNullable<Json>
          to_status: Database["public"]["Enums"]["lead_status"]
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          company: string
          created_at?: string
          from_status: Database["public"]["Enums"]["lead_status"]
          id?: never
          is_dial: boolean
          lead_id?: string | null
          lost_reason?: Database["public"]["Enums"]["lost_reason"] | null
          previous: NonNullable<Json>
          to_status: Database["public"]["Enums"]["lead_status"]
        }
        Update: {
          actor_id?: string
          company?: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["lead_status"]
          id?: never
          is_dial?: boolean
          lead_id?: string | null
          lost_reason?: Database["public"]["Enums"]["lost_reason"] | null
          previous?: NonNullable<Json>
          to_status?: Database["public"]["Enums"]["lead_status"]
        }
        Relationships: [
          {
            foreignKeyName: "status_changes_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_changes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      list_summaries: {
        Row: {
          created_at: string | null
          id: string | null
          lead_count: number | null
          name: string | null
          note: string | null
          owner_id: string | null
          sent_by: string | null
          sent_by_username: string | null
          source: Database["public"]["Enums"]["list_source"] | null
          transfer_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "lists_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lists_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      dashboard_callbacks: {
        Args: { p_scope?: string }
        Returns: {
          overdue: number
          today: number
        }[]
      }
      dashboard_daily: {
        Args: { p_scope?: string }
        Returns: {
          day: string
          dials: number
          positives: number
          sales: number
        }[]
      }
      delete_leads: {
        Args: { p_ids: string[] }
        Returns: string[]
      }
      find_duplicates: {
        Args: { p_phones: string[]; p_place_ids: string[] }
        Returns: {
          key: string
          kind: string
          list_name: string
          owner_username: string
        }[]
      }
      import_leads: {
        Args: {
          p_file_name: string
          p_rows: Json
          p_skipped: Json
          p_target: Json
          p_total: number
        }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      merge_lists: {
        Args: { p_list_ids: string[]; p_name: string }
        Returns: string
      }
      set_lead_status: {
        Args: {
          p_details?: Json
          p_lead_id: string
          p_status: Database["public"]["Enums"]["lead_status"]
        }
        Returns: Json
      }
      undo_status_change: { Args: { p_change_id: number }; Returns: Json }
    }
    Enums: {
      audit_rating: "good" | "average" | "bad"
      audit_status: "queued" | "running" | "done" | "failed"
      audit_step: "fetch" | "pagespeed" | "ranking" | "analyze" | "finalize"
      demo_channel: "email" | "whatsapp" | "facebook" | "instagram"
      invite_status: "pending" | "accepted" | "revoked"
      lead_status:
        | "new"
        | "no_answer"
        | "call_later"
        | "demo_awaiting"
        | "demo_sent"
        | "pending_payment"
        | "sold"
        | "lost"
      list_source: "import" | "manual" | "merge" | "transfer"
      lost_reason:
        | "not_interested"
        | "has_someone"
        | "too_expensive"
        | "business_closed"
        | "wrong_number"
        | "demo_not_bought"
      notification_type:
        | "demo_sent"
        | "sold"
        | "payment_recorded"
        | "transfer_received"
        | "transfer_accepted"
        | "transfer_declined"
        | "audit_finished"
        | "audit_failed"
      report_language: "en" | "hr"
      transfer_status: "pending" | "accepted" | "declined" | "cancelled"
      user_role: "admin" | "caller"
      website_kind: "web" | "social" | "booking" | "none"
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
      audit_rating: ["good", "average", "bad"],
      audit_status: ["queued", "running", "done", "failed"],
      audit_step: ["fetch", "pagespeed", "ranking", "analyze", "finalize"],
      demo_channel: ["email", "whatsapp", "facebook", "instagram"],
      invite_status: ["pending", "accepted", "revoked"],
      lead_status: [
        "new",
        "no_answer",
        "call_later",
        "demo_awaiting",
        "demo_sent",
        "pending_payment",
        "sold",
        "lost",
      ],
      list_source: ["import", "manual", "merge", "transfer"],
      lost_reason: [
        "not_interested",
        "has_someone",
        "too_expensive",
        "business_closed",
        "wrong_number",
        "demo_not_bought",
      ],
      notification_type: [
        "demo_sent",
        "sold",
        "payment_recorded",
        "transfer_received",
        "transfer_accepted",
        "transfer_declined",
        "audit_finished",
        "audit_failed",
      ],
      report_language: ["en", "hr"],
      transfer_status: ["pending", "accepted", "declined", "cancelled"],
      user_role: ["admin", "caller"],
      website_kind: ["web", "social", "booking", "none"],
    },
  },
} as const
