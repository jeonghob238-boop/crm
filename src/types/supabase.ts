export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      activities: {
        Row: {
          activity_type: Database["public"]["Enums"]["activity_type"]
          actor_id: string
          business_id: string
          content: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["lead_status"] | null
          id: string
          is_deleted: boolean
          metadata: Json
          occurred_at: string
          title: string
          to_status: Database["public"]["Enums"]["lead_status"] | null
          visit_outcome: Database["public"]["Enums"]["visit_outcome"] | null
          workspace_id: string
        }
        Insert: {
          activity_type: Database["public"]["Enums"]["activity_type"]
          actor_id: string
          business_id: string
          content?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["lead_status"] | null
          id?: string
          is_deleted?: boolean
          metadata?: Json
          occurred_at?: string
          title: string
          to_status?: Database["public"]["Enums"]["lead_status"] | null
          visit_outcome?: Database["public"]["Enums"]["visit_outcome"] | null
          workspace_id: string
        }
        Update: {
          activity_type?: Database["public"]["Enums"]["activity_type"]
          actor_id?: string
          business_id?: string
          content?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["lead_status"] | null
          id?: string
          is_deleted?: boolean
          metadata?: Json
          occurred_at?: string
          title?: string
          to_status?: Database["public"]["Enums"]["lead_status"] | null
          visit_outcome?: Database["public"]["Enums"]["visit_outcome"] | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      administrative_regions: {
        Row: {
          active: boolean
          aliases_json: Json
          code: string
          created_at: string
          full_name_ko: string
          level: Database["public"]["Enums"]["region_level"]
          name_ko: string
          parent_code: string | null
          region_group: Database["public"]["Enums"]["region_group"]
          short_label: string
          sort_order: number
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        Insert: {
          active?: boolean
          aliases_json?: Json
          code: string
          created_at?: string
          full_name_ko: string
          level: Database["public"]["Enums"]["region_level"]
          name_ko: string
          parent_code?: string | null
          region_group?: Database["public"]["Enums"]["region_group"]
          short_label: string
          sort_order?: number
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          active?: boolean
          aliases_json?: Json
          code?: string
          created_at?: string
          full_name_ko?: string
          level?: Database["public"]["Enums"]["region_level"]
          name_ko?: string
          parent_code?: string | null
          region_group?: Database["public"]["Enums"]["region_group"]
          short_label?: string
          sort_order?: number
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "administrative_regions_parent_code_fkey"
            columns: ["parent_code"]
            isOneToOne: false
            referencedRelation: "administrative_regions"
            referencedColumns: ["code"]
          },
        ]
      }
      appointments: {
        Row: {
          assigned_to: string
          business_id: string
          created_at: string
          created_by: string
          ends_at: string | null
          id: string
          memo: string | null
          reminder_minutes: number
          route_order: number | null
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          assigned_to: string
          business_id: string
          created_at?: string
          created_by: string
          ends_at?: string | null
          id?: string
          memo?: string | null
          reminder_minutes?: number
          route_order?: number | null
          starts_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          assigned_to?: string
          business_id?: string
          created_at?: string
          created_by?: string
          ends_at?: string | null
          id?: string
          memo?: string | null
          reminder_minutes?: number
          route_order?: number | null
          starts_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      business_source_records: {
        Row: {
          business_id: string
          created_at: string
          data_source_id: string
          first_seen_at: string
          id: string
          last_seen_at: string
          record_fingerprint: string
          source_record_id: string
          source_status: string | null
          source_updated_at: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          data_source_id: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          record_fingerprint: string
          source_record_id: string
          source_status?: string | null
          source_updated_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          data_source_id?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          record_fingerprint?: string
          source_record_id?: string
          source_status?: string | null
          source_updated_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_source_records_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_source_records_data_source_id_fkey"
            columns: ["data_source_id"]
            isOneToOne: false
            referencedRelation: "data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "business_source_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address_normalized: string
          address_raw: string
          assigned_to: string | null
          business_name: string
          business_no: string | null
          business_number_hash: string | null
          business_start_date: string | null
          city: string | null
          closed_at: string | null
          coordinate_source: string | null
          created_at: string
          deleted_at: string | null
          district: string | null
          do_not_call: boolean
          do_not_call_at: string | null
          dong: string | null
          excluded: boolean
          excluded_reason: string | null
          fingerprint: string | null
          first_seen_at: string | null
          freshness_tier: Database["public"]["Enums"]["freshness_tier"]
          geocode_confidence:
            | Database["public"]["Enums"]["confidence_level"]
            | null
          geocode_status: Database["public"]["Enums"]["geocode_status"]
          geocoded_at: string | null
          grade: Database["public"]["Enums"]["business_grade"]
          id: string
          industry_category: string | null
          industry_name: string
          is_address_masked: boolean
          is_name_masked: boolean
          is_phone_masked: boolean
          is_road_address: boolean
          last_contacted_at: string | null
          last_seen_at: string | null
          latitude: number | null
          lead_status: Database["public"]["Enums"]["lead_status"]
          longitude: number | null
          manual_override: boolean
          manual_review_reason: string | null
          manual_review_required: boolean
          next_action_at: string | null
          normalized_name: string
          opened_at: string | null
          opened_at_source: Database["public"]["Enums"]["opened_at_source"]
          operation_status: Database["public"]["Enums"]["operation_status"]
          override_reason: string | null
          permit_date: string | null
          permit_number: string | null
          phone_normalized: string | null
          phone_raw: string | null
          province: string | null
          recommendation_grade: Database["public"]["Enums"]["recommendation_grade_v2"]
          recommendation_reasons: Json
          recommendation_reasons_json: Json
          recommendation_rule_version: number
          recommendation_score: number
          recommendation_scored_at: string | null
          rule_version: number
          score: number
          source_file_name: string | null
          source_import_id: string | null
          source_status: string | null
          source_updated_at: string | null
          start_date_basis: Database["public"]["Enums"]["start_date_basis"]
          start_date_confidence: Database["public"]["Enums"]["confidence_level"]
          updated_at: string
          version: number
          workspace_id: string
        }
        Insert: {
          address_normalized: string
          address_raw: string
          assigned_to?: string | null
          business_name: string
          business_no?: string | null
          business_number_hash?: string | null
          business_start_date?: string | null
          city?: string | null
          closed_at?: string | null
          coordinate_source?: string | null
          created_at?: string
          deleted_at?: string | null
          district?: string | null
          do_not_call?: boolean
          do_not_call_at?: string | null
          dong?: string | null
          excluded?: boolean
          excluded_reason?: string | null
          fingerprint?: string | null
          first_seen_at?: string | null
          freshness_tier?: Database["public"]["Enums"]["freshness_tier"]
          geocode_confidence?:
            | Database["public"]["Enums"]["confidence_level"]
            | null
          geocode_status?: Database["public"]["Enums"]["geocode_status"]
          geocoded_at?: string | null
          grade?: Database["public"]["Enums"]["business_grade"]
          id?: string
          industry_category?: string | null
          industry_name: string
          is_address_masked?: boolean
          is_name_masked?: boolean
          is_phone_masked?: boolean
          is_road_address?: boolean
          last_contacted_at?: string | null
          last_seen_at?: string | null
          latitude?: number | null
          lead_status?: Database["public"]["Enums"]["lead_status"]
          longitude?: number | null
          manual_override?: boolean
          manual_review_reason?: string | null
          manual_review_required?: boolean
          next_action_at?: string | null
          normalized_name: string
          opened_at?: string | null
          opened_at_source?: Database["public"]["Enums"]["opened_at_source"]
          operation_status?: Database["public"]["Enums"]["operation_status"]
          override_reason?: string | null
          permit_date?: string | null
          permit_number?: string | null
          phone_normalized?: string | null
          phone_raw?: string | null
          province?: string | null
          recommendation_grade?: Database["public"]["Enums"]["recommendation_grade_v2"]
          recommendation_reasons?: Json
          recommendation_reasons_json?: Json
          recommendation_rule_version?: number
          recommendation_score?: number
          recommendation_scored_at?: string | null
          rule_version?: number
          score?: number
          source_file_name?: string | null
          source_import_id?: string | null
          source_status?: string | null
          source_updated_at?: string | null
          start_date_basis?: Database["public"]["Enums"]["start_date_basis"]
          start_date_confidence?: Database["public"]["Enums"]["confidence_level"]
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          address_normalized?: string
          address_raw?: string
          assigned_to?: string | null
          business_name?: string
          business_no?: string | null
          business_number_hash?: string | null
          business_start_date?: string | null
          city?: string | null
          closed_at?: string | null
          coordinate_source?: string | null
          created_at?: string
          deleted_at?: string | null
          district?: string | null
          do_not_call?: boolean
          do_not_call_at?: string | null
          dong?: string | null
          excluded?: boolean
          excluded_reason?: string | null
          fingerprint?: string | null
          first_seen_at?: string | null
          freshness_tier?: Database["public"]["Enums"]["freshness_tier"]
          geocode_confidence?:
            | Database["public"]["Enums"]["confidence_level"]
            | null
          geocode_status?: Database["public"]["Enums"]["geocode_status"]
          geocoded_at?: string | null
          grade?: Database["public"]["Enums"]["business_grade"]
          id?: string
          industry_category?: string | null
          industry_name?: string
          is_address_masked?: boolean
          is_name_masked?: boolean
          is_phone_masked?: boolean
          is_road_address?: boolean
          last_contacted_at?: string | null
          last_seen_at?: string | null
          latitude?: number | null
          lead_status?: Database["public"]["Enums"]["lead_status"]
          longitude?: number | null
          manual_override?: boolean
          manual_review_reason?: string | null
          manual_review_required?: boolean
          next_action_at?: string | null
          normalized_name?: string
          opened_at?: string | null
          opened_at_source?: Database["public"]["Enums"]["opened_at_source"]
          operation_status?: Database["public"]["Enums"]["operation_status"]
          override_reason?: string | null
          permit_date?: string | null
          permit_number?: string | null
          phone_normalized?: string | null
          phone_raw?: string | null
          province?: string | null
          recommendation_grade?: Database["public"]["Enums"]["recommendation_grade_v2"]
          recommendation_reasons?: Json
          recommendation_reasons_json?: Json
          recommendation_rule_version?: number
          recommendation_score?: number
          recommendation_scored_at?: string | null
          rule_version?: number
          score?: number
          source_file_name?: string | null
          source_import_id?: string | null
          source_status?: string | null
          source_updated_at?: string | null
          start_date_basis?: Database["public"]["Enums"]["start_date_basis"]
          start_date_confidence?: Database["public"]["Enums"]["confidence_level"]
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "businesses_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "businesses_source_import_id_fkey"
            columns: ["source_import_id"]
            isOneToOne: false
            referencedRelation: "import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "businesses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      data_sources: {
        Row: {
          code: string
          connector_version: number
          coverage_note: string | null
          coverage_status: Database["public"]["Enums"]["coverage_status"]
          created_at: string
          enabled: boolean
          id: string
          last_error_code: string | null
          last_success_at: string | null
          name: string
          next_run_at: string | null
          updated_at: string
        }
        Insert: {
          code: string
          connector_version?: number
          coverage_note?: string | null
          coverage_status?: Database["public"]["Enums"]["coverage_status"]
          created_at?: string
          enabled?: boolean
          id?: string
          last_error_code?: string | null
          last_success_at?: string | null
          name: string
          next_run_at?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          connector_version?: number
          coverage_note?: string | null
          coverage_status?: Database["public"]["Enums"]["coverage_status"]
          created_at?: string
          enabled?: boolean
          id?: string
          last_error_code?: string | null
          last_success_at?: string | null
          name?: string
          next_run_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      duplicate_review_queue: {
        Row: {
          business_id_a: string
          business_id_b: string
          confidence: number
          created_at: string
          id: string
          match_evidence: Json
          match_rule: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["duplicate_review_status"]
          updated_at: string
          workspace_id: string
        }
        Insert: {
          business_id_a: string
          business_id_b: string
          confidence: number
          created_at?: string
          id?: string
          match_evidence?: Json
          match_rule: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["duplicate_review_status"]
          updated_at?: string
          workspace_id: string
        }
        Update: {
          business_id_a?: string
          business_id_b?: string
          confidence?: number
          created_at?: string
          id?: string
          match_evidence?: Json
          match_rule?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["duplicate_review_status"]
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "duplicate_review_queue_business_id_a_fkey"
            columns: ["business_id_a"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duplicate_review_queue_business_id_b_fkey"
            columns: ["business_id_b"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duplicate_review_queue_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duplicate_review_queue_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      field_ratings: {
        Row: {
          business_id: string
          created_at: string
          fit: Database["public"]["Enums"]["field_fit"] | null
          id: string
          memo: string | null
          rating: number
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          fit?: Database["public"]["Enums"]["field_fit"] | null
          id?: string
          memo?: string | null
          rating: number
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          fit?: Database["public"]["Enums"]["field_fit"] | null
          id?: string
          memo?: string | null
          rating?: number
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_ratings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_ratings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_ratings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      geocode_cache: {
        Row: {
          address_normalized: string
          created_at: string
          latitude: number | null
          longitude: number | null
          provider_response: Json | null
          status: Database["public"]["Enums"]["geocode_status"]
          updated_at: string
        }
        Insert: {
          address_normalized: string
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          provider_response?: Json | null
          status?: Database["public"]["Enums"]["geocode_status"]
          updated_at?: string
        }
        Update: {
          address_normalized?: string
          created_at?: string
          latitude?: number | null
          longitude?: number | null
          provider_response?: Json | null
          status?: Database["public"]["Enums"]["geocode_status"]
          updated_at?: string
        }
        Relationships: []
      }
      import_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_rows: number
          excluded_rows: number
          file_hash: string
          file_name: string
          id: string
          inserted_rows: number
          status: Database["public"]["Enums"]["import_status"]
          summary: Json
          total_rows: number
          updated_rows: number
          uploaded_by: string
          workspace_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_rows?: number
          excluded_rows?: number
          file_hash: string
          file_name: string
          id?: string
          inserted_rows?: number
          status?: Database["public"]["Enums"]["import_status"]
          summary?: Json
          total_rows?: number
          updated_rows?: number
          uploaded_by: string
          workspace_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_rows?: number
          excluded_rows?: number
          file_hash?: string
          file_name?: string
          id?: string
          inserted_rows?: number
          status?: Database["public"]["Enums"]["import_status"]
          summary?: Json
          total_rows?: number
          updated_rows?: number
          uploaded_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_runs_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          is_active: boolean
          phone: string | null
        }
        Insert: {
          created_at?: string
          display_name: string
          id: string
          is_active?: boolean
          phone?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
        }
        Relationships: []
      }
      raw_business_events: {
        Row: {
          collected_at: string
          created_at: string
          data_source_id: string
          id: string
          payload_checksum: string
          payload_json: Json
          processing_status: Database["public"]["Enums"]["raw_event_processing_status"]
          quarantine_reason: string | null
          source_record_id: string
          source_sync_run_id: string | null
          source_updated_at: string | null
          workspace_id: string
        }
        Insert: {
          collected_at?: string
          created_at?: string
          data_source_id: string
          id?: string
          payload_checksum: string
          payload_json: Json
          processing_status?: Database["public"]["Enums"]["raw_event_processing_status"]
          quarantine_reason?: string | null
          source_record_id: string
          source_sync_run_id?: string | null
          source_updated_at?: string | null
          workspace_id: string
        }
        Update: {
          collected_at?: string
          created_at?: string
          data_source_id?: string
          id?: string
          payload_checksum?: string
          payload_json?: Json
          processing_status?: Database["public"]["Enums"]["raw_event_processing_status"]
          quarantine_reason?: string | null
          source_record_id?: string
          source_sync_run_id?: string | null
          source_updated_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "raw_business_events_data_source_id_fkey"
            columns: ["data_source_id"]
            isOneToOne: false
            referencedRelation: "data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "raw_business_events_source_sync_run_id_fkey"
            columns: ["source_sync_run_id"]
            isOneToOne: false
            referencedRelation: "source_sync_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "raw_business_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      recommendation_rules: {
        Row: {
          category: string
          created_at: string
          id: string
          is_active: boolean
          keyword: string
          priority: number
          rule_type: Database["public"]["Enums"]["recommendation_rule_type"]
          score_value: number
          version: number
          workspace_id: string | null
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          is_active?: boolean
          keyword: string
          priority?: number
          rule_type: Database["public"]["Enums"]["recommendation_rule_type"]
          score_value?: number
          version?: number
          workspace_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_active?: boolean
          keyword?: string
          priority?: number
          rule_type?: Database["public"]["Enums"]["recommendation_rule_type"]
          score_value?: number
          version?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recommendation_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      route_plans: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          default_visit_minutes: number
          end_address: string | null
          end_latitude: number | null
          end_longitude: number | null
          generated_at: string
          id: string
          matrix_provider: string
          optimization_version: number
          route_date: string
          start_address: string | null
          start_latitude: number | null
          start_longitude: number | null
          status: Database["public"]["Enums"]["route_plan_status"]
          total_travel_seconds: number
          total_visit_seconds: number
          updated_at: string
          used_fallback: boolean
          work_end: string
          work_start: string
          workspace_id: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          default_visit_minutes?: number
          end_address?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          generated_at?: string
          id?: string
          matrix_provider?: string
          optimization_version?: number
          route_date: string
          start_address?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          status?: Database["public"]["Enums"]["route_plan_status"]
          total_travel_seconds?: number
          total_visit_seconds?: number
          updated_at?: string
          used_fallback?: boolean
          work_end?: string
          work_start?: string
          workspace_id: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          default_visit_minutes?: number
          end_address?: string | null
          end_latitude?: number | null
          end_longitude?: number | null
          generated_at?: string
          id?: string
          matrix_provider?: string
          optimization_version?: number
          route_date?: string
          start_address?: string | null
          start_latitude?: number | null
          start_longitude?: number | null
          status?: Database["public"]["Enums"]["route_plan_status"]
          total_travel_seconds?: number
          total_visit_seconds?: number
          updated_at?: string
          used_fallback?: boolean
          work_end?: string
          work_start?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_plans_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_plans_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      route_stops: {
        Row: {
          actual_arrival_at: string | null
          actual_departure_at: string | null
          appointment_id: string | null
          business_id: string
          created_at: string
          id: string
          is_fixed: boolean
          planned_arrival_at: string | null
          planned_departure_at: string | null
          route_plan_id: string
          sequence: number
          skip_reason: string | null
          status: Database["public"]["Enums"]["route_stop_status"]
          travel_seconds_from_previous: number
          updated_at: string
          workspace_id: string
        }
        Insert: {
          actual_arrival_at?: string | null
          actual_departure_at?: string | null
          appointment_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          is_fixed?: boolean
          planned_arrival_at?: string | null
          planned_departure_at?: string | null
          route_plan_id: string
          sequence: number
          skip_reason?: string | null
          status?: Database["public"]["Enums"]["route_stop_status"]
          travel_seconds_from_previous?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          actual_arrival_at?: string | null
          actual_departure_at?: string | null
          appointment_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          is_fixed?: boolean
          planned_arrival_at?: string | null
          planned_departure_at?: string | null
          route_plan_id?: string
          sequence?: number
          skip_reason?: string | null
          status?: Database["public"]["Enums"]["route_stop_status"]
          travel_seconds_from_previous?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_stops_appointment_id_fkey"
            columns: ["appointment_id"]
            isOneToOne: false
            referencedRelation: "appointments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_stops_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_stops_route_plan_id_fkey"
            columns: ["route_plan_id"]
            isOneToOne: false
            referencedRelation: "route_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_stops_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_region_presets: {
        Row: {
          created_at: string
          days: number | null
          id: string
          industries: Json
          is_default: boolean
          min_score: number | null
          name: string
          regions: Json
          workspace_id: string
        }
        Insert: {
          created_at?: string
          days?: number | null
          id?: string
          industries?: Json
          is_default?: boolean
          min_score?: number | null
          name: string
          regions?: Json
          workspace_id: string
        }
        Update: {
          created_at?: string
          days?: number | null
          id?: string
          industries?: Json
          is_default?: boolean
          min_score?: number | null
          name?: string
          regions?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_region_presets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      source_sync_runs: {
        Row: {
          checkpoint_json: Json
          created_at: string
          data_source_id: string
          date_from: string | null
          date_to: string | null
          duplicate_count: number
          error_summary_redacted: string | null
          fetched_count: number
          finished_at: string | null
          id: string
          new_count: number
          quarantined_count: number
          started_at: string
          status: Database["public"]["Enums"]["source_sync_status"]
          updated_at: string
          updated_count: number
          workspace_id: string
        }
        Insert: {
          checkpoint_json?: Json
          created_at?: string
          data_source_id: string
          date_from?: string | null
          date_to?: string | null
          duplicate_count?: number
          error_summary_redacted?: string | null
          fetched_count?: number
          finished_at?: string | null
          id?: string
          new_count?: number
          quarantined_count?: number
          started_at?: string
          status?: Database["public"]["Enums"]["source_sync_status"]
          updated_at?: string
          updated_count?: number
          workspace_id: string
        }
        Update: {
          checkpoint_json?: Json
          created_at?: string
          data_source_id?: string
          date_from?: string | null
          date_to?: string | null
          duplicate_count?: number
          error_summary_redacted?: string | null
          fetched_count?: number
          finished_at?: string | null
          id?: string
          new_count?: number
          quarantined_count?: number
          started_at?: string
          status?: Database["public"]["Enums"]["source_sync_status"]
          updated_at?: string
          updated_count?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_sync_runs_data_source_id_fkey"
            columns: ["data_source_id"]
            isOneToOne: false
            referencedRelation: "data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_sync_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_mutations: {
        Row: {
          applied_at: string
          entity_id: string
          entity_type: string
          id: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          applied_at?: string
          entity_id: string
          entity_type: string
          id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          applied_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_mutations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_mutations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_time_cache: {
        Row: {
          cache_key: string
          created_at: string
          destination_latitude: number
          destination_longitude: number
          distance_meters: number
          duration_seconds: number
          expires_at: string
          origin_latitude: number
          origin_longitude: number
          provider: string
          time_bucket: string
          updated_at: string
        }
        Insert: {
          cache_key: string
          created_at?: string
          destination_latitude: number
          destination_longitude: number
          distance_meters: number
          duration_seconds: number
          expires_at: string
          origin_latitude: number
          origin_longitude: number
          provider: string
          time_bucket: string
          updated_at?: string
        }
        Update: {
          cache_key?: string
          created_at?: string
          destination_latitude?: number
          destination_longitude?: number
          distance_meters?: number
          duration_seconds?: number
          expires_at?: string
          origin_latitude?: number
          origin_longitude?: number
          provider?: string
          time_bucket?: string
          updated_at?: string
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["user_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          default_region_preset_id: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_region_preset_id?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_region_preset_id?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_default_region_preset_id_fk"
            columns: ["default_region_preset_id"]
            isOneToOne: false
            referencedRelation: "saved_region_presets"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_workspace_and_join_as_admin: {
        Args: { workspace_name: string }
        Returns: {
          created_at: string
          default_region_preset_id: string | null
          id: string
          name: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "workspaces"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      has_workspace_role: {
        Args: {
          p_roles: Database["public"]["Enums"]["user_role"][]
          p_workspace_id: string
        }
        Returns: boolean
      }
      is_workspace_member: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
    }
    Enums: {
      activity_type:
        | "IMPORT"
        | "CALL_ATTEMPT"
        | "CALL_CONNECTED"
        | "SMS"
        | "KAKAO_MESSAGE"
        | "VISIT"
        | "QUOTE"
        | "STATUS_CHANGE"
        | "MEMO"
        | "DO_NOT_CALL"
      appointment_status: "SCHEDULED" | "COMPLETED" | "CANCELED" | "NO_SHOW"
      business_grade: "A" | "B" | "C" | "EXCLUDED"
      confidence_level: "HIGH" | "MEDIUM" | "LOW"
      coverage_status: "NORMAL" | "PARTIAL" | "UNSUPPORTED" | "ERROR"
      duplicate_review_status: "PENDING" | "MERGED" | "SEPARATE"
      field_fit: "HIGH" | "MEDIUM" | "LOW"
      freshness_tier: "S" | "A" | "B" | "C" | "OLD" | "UNKNOWN"
      geocode_status: "PENDING" | "SUCCESS" | "FAILED"
      import_status: "ANALYZING" | "READY" | "IMPORTING" | "DONE" | "FAILED"
      lead_status:
        | "NEW"
        | "CALL_QUEUED"
        | "CALLING"
        | "INTERESTED"
        | "QUOTE_SENT"
        | "VISIT_SCHEDULED"
        | "NEGOTIATING"
        | "WON"
        | "HOLD"
        | "LOST"
        | "DO_NOT_CALL"
      opened_at_source: "LICENSE_DATE" | "PORTAL_REGISTERED_AT" | "UNKNOWN"
      operation_status: "OPEN" | "SUSPENDED" | "CLOSED" | "UNKNOWN"
      raw_event_processing_status:
        | "PENDING"
        | "PROCESSED"
        | "QUARANTINED"
        | "SKIPPED"
      recommendation_grade_v2: "A_PLUS" | "A" | "B" | "C" | "D" | "EXCLUDED"
      recommendation_rule_type: "INCLUDE" | "EXCLUDE" | "SCORE"
      region_group:
        | "BUCHEON"
        | "INCHEON"
        | "SEOUL"
        | "GYEONGGI"
        | "BUSAN"
        | "DAEGU"
        | "OTHER"
      region_level: "COUNTRY" | "METRO" | "DISTRICT" | "TOWN"
      route_plan_status: "DRAFT" | "ACTIVE" | "COMPLETED" | "CANCELLED"
      route_stop_status:
        | "PLANNED"
        | "EN_ROUTE"
        | "ARRIVED"
        | "COMPLETED"
        | "SKIPPED"
      source_sync_status: "RUNNING" | "SUCCESS" | "PARTIAL" | "FAILED"
      start_date_basis: "OPENED_AT" | "PERMIT_DATE" | "UNKNOWN"
      user_role: "ADMIN" | "CALLER" | "FIELD"
      visit_outcome:
        | "INTERESTED"
        | "QUOTE_REQUESTED"
        | "REVISIT_REQUIRED"
        | "ABSENT"
        | "REJECTED"
        | "CLOSED_CONFIRMED"
        | "ADDRESS_ERROR"
        | "DO_NOT_VISIT"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      activity_type: [
        "IMPORT",
        "CALL_ATTEMPT",
        "CALL_CONNECTED",
        "SMS",
        "KAKAO_MESSAGE",
        "VISIT",
        "QUOTE",
        "STATUS_CHANGE",
        "MEMO",
        "DO_NOT_CALL",
      ],
      appointment_status: ["SCHEDULED", "COMPLETED", "CANCELED", "NO_SHOW"],
      business_grade: ["A", "B", "C", "EXCLUDED"],
      confidence_level: ["HIGH", "MEDIUM", "LOW"],
      coverage_status: ["NORMAL", "PARTIAL", "UNSUPPORTED", "ERROR"],
      duplicate_review_status: ["PENDING", "MERGED", "SEPARATE"],
      field_fit: ["HIGH", "MEDIUM", "LOW"],
      freshness_tier: ["S", "A", "B", "C", "OLD", "UNKNOWN"],
      geocode_status: ["PENDING", "SUCCESS", "FAILED"],
      import_status: ["ANALYZING", "READY", "IMPORTING", "DONE", "FAILED"],
      lead_status: [
        "NEW",
        "CALL_QUEUED",
        "CALLING",
        "INTERESTED",
        "QUOTE_SENT",
        "VISIT_SCHEDULED",
        "NEGOTIATING",
        "WON",
        "HOLD",
        "LOST",
        "DO_NOT_CALL",
      ],
      opened_at_source: ["LICENSE_DATE", "PORTAL_REGISTERED_AT", "UNKNOWN"],
      operation_status: ["OPEN", "SUSPENDED", "CLOSED", "UNKNOWN"],
      raw_event_processing_status: [
        "PENDING",
        "PROCESSED",
        "QUARANTINED",
        "SKIPPED",
      ],
      recommendation_grade_v2: ["A_PLUS", "A", "B", "C", "D", "EXCLUDED"],
      recommendation_rule_type: ["INCLUDE", "EXCLUDE", "SCORE"],
      region_group: [
        "BUCHEON",
        "INCHEON",
        "SEOUL",
        "GYEONGGI",
        "BUSAN",
        "DAEGU",
        "OTHER",
      ],
      region_level: ["COUNTRY", "METRO", "DISTRICT", "TOWN"],
      route_plan_status: ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"],
      route_stop_status: [
        "PLANNED",
        "EN_ROUTE",
        "ARRIVED",
        "COMPLETED",
        "SKIPPED",
      ],
      source_sync_status: ["RUNNING", "SUCCESS", "PARTIAL", "FAILED"],
      start_date_basis: ["OPENED_AT", "PERMIT_DATE", "UNKNOWN"],
      user_role: ["ADMIN", "CALLER", "FIELD"],
      visit_outcome: [
        "INTERESTED",
        "QUOTE_REQUESTED",
        "REVISIT_REQUIRED",
        "ABSENT",
        "REJECTED",
        "CLOSED_CONFIRMED",
        "ADDRESS_ERROR",
        "DO_NOT_VISIT",
      ],
    },
  },
} as const

