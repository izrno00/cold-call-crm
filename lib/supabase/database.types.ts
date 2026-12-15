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
      commission_payments: {
        Row: {
          amount: number
          commission_id: string
          created_at: string
          created_by: string
          id: string
          note: string | null
          paid_on: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          commission_id: string
          created_at?: string
          created_by: string
          id?: string
          note?: string | null
          paid_on: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          commission_id?: string
          created_at?: string
          created_by?: string
          id?: string
          note?: string | null
          paid_on?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "commission_balances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_commission_id_fkey"
            columns: ["commission_id"]
            isOneToOne: false
            referencedRelation: "sales_overview"
            referencedColumns: ["commission_id"]
          },
          {
            foreignKeyName: "commission_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commissions: {
        Row: {
          amount: number
          company: string
          created_at: string
          currency: string
          id: string
          sale_id: string
          sold_on: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          company: string
          created_at?: string
          currency?: string
          id?: string
          sale_id: string
          sold_on: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          company?: string
          created_at?: string
          currency?: string
          id?: string
          sale_id?: string
          sold_on?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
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
          {
            foreignKeyName: "leads_pending_transfer_id_fkey"
            columns: ["pending_transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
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
          {
            foreignKeyName: "lists_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          lead_id: string | null
          read_at: string | null
          status_change_id: number | null
          transfer_id: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          lead_id?: string | null
          read_at?: string | null
          status_change_id?: number | null
          transfer_id?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          lead_id?: string | null
          read_at?: string | null
          status_change_id?: number | null
          transfer_id?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_status_change_id_fkey"
            columns: ["status_change_id"]
            isOneToOne: false
            referencedRelation: "status_changes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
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
      sales: {
        Row: {
          company: string
          created_at: string
          currency: string
          id: string
          lead_id: string | null
          note: string | null
          sale_amount: number
          seller_id: string
          sold_by: string
          sold_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company: string
          created_at?: string
          currency?: string
          id?: string
          lead_id?: string | null
          note?: string | null
          sale_amount: number
          seller_id: string
          sold_by: string
          sold_on: string
          updated_at?: string
        }
        Update: {
          company?: string
          created_at?: string
          currency?: string
          id?: string
          lead_id?: string | null
          note?: string | null
          sale_amount?: number
          seller_id?: string
          sold_by?: string
          sold_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_sold_by_fkey"
            columns: ["sold_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
      transfers: {
        Row: {
          created_at: string
          from_user: string
          id: string
          lead_count: number
          list_name: string
          note: string | null
          responded_at: string | null
          source_list_id: string | null
          status: Database["public"]["Enums"]["transfer_status"]
          status_counts: NonNullable<Json>
          to_user: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_user: string
          id?: string
          lead_count: number
          list_name: string
          note?: string | null
          responded_at?: string | null
          source_list_id?: string | null
          status?: Database["public"]["Enums"]["transfer_status"]
          status_counts: NonNullable<Json>
          to_user: string
        }
        Update: {
          created_at?: string
          from_user?: string
          id?: string
          lead_count?: number
          list_name?: string
          note?: string | null
          responded_at?: string | null
          source_list_id?: string | null
          status?: Database["public"]["Enums"]["transfer_status"]
          status_counts?: NonNullable<Json>
          to_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfers_from_user_fkey"
            columns: ["from_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_source_list_id_fkey"
            columns: ["source_list_id"]
            isOneToOne: false
            referencedRelation: "list_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_source_list_id_fkey"
            columns: ["source_list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_to_user_fkey"
            columns: ["to_user"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      commission_balances: {
        Row: {
          amount: number | null
          company: string | null
          currency: string | null
          id: string | null
          owed: number | null
          paid: number | null
          sale_id: string | null
          sold_on: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: true
            referencedRelation: "sales_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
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
          {
            foreignKeyName: "lists_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_overview: {
        Row: {
          commission: number | null
          commission_id: string | null
          company: string | null
          created_at: string | null
          currency: string | null
          id: string | null
          lead_id: string | null
          note: string | null
          owed: number | null
          paid: number | null
          previous_status: Database["public"]["Enums"]["lead_status"] | null
          sale_amount: number | null
          seller_active: boolean | null
          seller_id: string | null
          seller_username: string | null
          sold_on: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_notification: {
        Args: {
          p_change?: number
          p_data: Json
          p_lead?: string
          p_transfer?: string
          p_type: Database["public"]["Enums"]["notification_type"]
          p_user: string
        }
        Returns: undefined
      }
      admin_update_user_settings: {
        Args: {
          p_audit_daily_limit: number
          p_ranking_allowed: boolean
          p_user: string
        }
        Returns: undefined
      }
      admin_user_stats: {
        Args: { p_month: string; p_user?: string }
        Returns: {
          audit_daily_limit: number
          deactivated_at: string
          dials: number
          earned: number
          email: string
          follow_ups_due: number
          is_active: boolean
          lost: number
          lost_reasons: Json
          owed: number
          paid: number
          positives: number
          ranking_check_allowed: boolean
          role: Database["public"]["Enums"]["user_role"]
          sales: number
          user_id: string
          username: string
        }[]
      }
      cancel_sale: { Args: { p_sale_id: string }; Returns: undefined }
      cancel_transfer: { Args: { p_transfer_id: string }; Returns: undefined }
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
      dashboard_earnings: {
        Args: { p_scope?: string }
        Returns: {
          earned_month: number
          owed_total: number
          paid_month: number
          revenue_month: number
        }[]
      }
      deactivate_user: {
        Args: { p_leads_action: string; p_user: string }
        Returns: undefined
      }
      deactivation_preview: { Args: { p_user: string }; Returns: Json }
      delete_commission_payment: {
        Args: { p_payment_id: string }
        Returns: undefined
      }
      delete_leads: { Args: { p_ids: string[] }; Returns: string[] }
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
      mark_morning_email_sent: {
        Args: { p_day: string; p_user: string }
        Returns: undefined
      }
      mark_sold: {
        Args: {
          p_commission: number
          p_commission_paid?: boolean
          p_lead_id: string
          p_note?: string
          p_sale_amount: number
          p_sold_on: string
        }
        Returns: Json
      }
      merge_lists: {
        Args: { p_list_ids: string[]; p_name: string }
        Returns: string
      }
      money_amount: {
        Args: { p_allow_zero?: boolean; p_amount: number; p_name: string }
        Returns: number
      }
      money_day: {
        Args: { p_day: string; p_name: string; p_today: string }
        Returns: string
      }
      money_note: { Args: { p_note: string }; Returns: string }
      morning_email_recipients: {
        Args: { p_now?: string }
        Returns: {
          callbacks: Json
          callbacks_total: number
          email: string
          follow_ups: Json
          follow_ups_total: number
          local_day: string
          overdue: Json
          overdue_total: number
          queue_demo: number
          queue_payment: number
          timezone: string
          user_id: string
          username: string
        }[]
      }
      pay_all_commissions: {
        Args: {
          p_expected_total: number
          p_note: string
          p_paid_on: string
          p_user: string
        }
        Returns: number
      }
      reactivate_user: { Args: { p_user: string }; Returns: undefined }
      record_commission_payment: {
        Args: {
          p_amount: number
          p_commission_id: string
          p_note?: string
          p_paid_on: string
        }
        Returns: string
      }
      release_transfer: {
        Args: {
          p_status: Database["public"]["Enums"]["transfer_status"]
          p_transfer_id: string
        }
        Returns: undefined
      }
      require_admin: { Args: Record<PropertyKey, never>; Returns: string }
      respond_transfer: {
        Args: {
          p_accept: boolean
          p_target_list_id?: string
          p_transfer_id: string
        }
        Returns: Json
      }
      sales_totals: {
        Args: { p_month?: string }
        Returns: {
          commission: number
          owed: number
          paid: number
          revenue: number
          sales: number
        }[]
      }
      send_leads: {
        Args: {
          p_lead_ids?: string[]
          p_list_id?: string
          p_note?: string
          p_to_user: string
        }
        Returns: Json
      }
      send_preview: {
        Args: { p_lead_ids?: string[]; p_list_id?: string }
        Returns: Json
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
      update_commission_payment: {
        Args: {
          p_amount: number
          p_note?: string
          p_paid_on: string
          p_payment_id: string
        }
        Returns: undefined
      }
      update_sale: {
        Args: {
          p_commission: number
          p_note?: string
          p_sale_amount: number
          p_sale_id: string
          p_sold_on: string
        }
        Returns: undefined
      }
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
        | "lead_lost"
        | "sale_cancelled"
        | "payment_recorded"
        | "transfer_received"
        | "transfer_accepted"
        | "transfer_declined"
        | "queue_new"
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
        "lead_lost",
        "sale_cancelled",
        "payment_recorded",
        "transfer_received",
        "transfer_accepted",
        "transfer_declined",
        "queue_new",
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
