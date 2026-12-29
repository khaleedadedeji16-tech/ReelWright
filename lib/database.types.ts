/**
 * TypeScript types for the database.
 *
 * Written to match supabase/migrations exactly, in the same shape the
 * Supabase type generator produces, so they work with the Supabase clients.
 * When a migration adds or changes a table, column or enum, update this
 * file in the same commit.
 *
 * Notes:
 * - uuid and timestamptz values arrive as strings.
 * - integer, bigint and numeric values arrive as numbers.
 * - "Insert" and "Update" describe the table's columns, not what a user is
 *   allowed to write. Row level security and column permissions decide that
 *   (see the "Database" section of CLAUDE.md).
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          id: string;
          actor_user_id: string | null;
          actor_label: string | null;
          action: string;
          target_table: string | null;
          target_id: string | null;
          target_label: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_user_id?: string | null;
          actor_label?: string | null;
          action: string;
          target_table?: string | null;
          target_id?: string | null;
          target_label?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_user_id?: string | null;
          actor_label?: string | null;
          action?: string;
          target_table?: string | null;
          target_id?: string | null;
          target_label?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      ai_helper_chats: {
        Row: {
          id: string;
          user_id: string;
          purpose: Database["public"]["Enums"]["ai_helper_purpose"];
          title: string | null;
          story_plan_id: string | null;
          job_id: string | null;
          last_message_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          purpose?: Database["public"]["Enums"]["ai_helper_purpose"];
          title?: string | null;
          story_plan_id?: string | null;
          job_id?: string | null;
          last_message_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          purpose?: Database["public"]["Enums"]["ai_helper_purpose"];
          title?: string | null;
          story_plan_id?: string | null;
          job_id?: string | null;
          last_message_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_helper_chats_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_helper_chats_story_plan_id_fkey";
            columns: ["story_plan_id"];
            isOneToOne: false;
            referencedRelation: "story_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_helper_messages: {
        Row: {
          id: string;
          ai_helper_chat_id: string;
          user_id: string;
          role: Database["public"]["Enums"]["ai_helper_message_role"];
          body: string;
          model: string | null;
          input_tokens: number;
          output_tokens: number;
          cost_usd: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          ai_helper_chat_id: string;
          user_id: string;
          role: Database["public"]["Enums"]["ai_helper_message_role"];
          body: string;
          model?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          cost_usd?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          ai_helper_chat_id?: string;
          user_id?: string;
          role?: Database["public"]["Enums"]["ai_helper_message_role"];
          body?: string;
          model?: string | null;
          input_tokens?: number;
          output_tokens?: number;
          cost_usd?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_helper_messages_ai_helper_chat_id_fkey";
            columns: ["ai_helper_chat_id"];
            isOneToOne: false;
            referencedRelation: "ai_helper_chats";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_helper_usage_daily: {
        Row: {
          user_id: string;
          usage_date: string;
          chat_count: number;
          user_message_count: number;
          assistant_message_count: number;
          input_tokens: number;
          output_tokens: number;
          cost_usd: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          usage_date: string;
          chat_count?: number;
          user_message_count?: number;
          assistant_message_count?: number;
          input_tokens?: number;
          output_tokens?: number;
          cost_usd?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          usage_date?: string;
          chat_count?: number;
          user_message_count?: number;
          assistant_message_count?: number;
          input_tokens?: number;
          output_tokens?: number;
          cost_usd?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      books: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          author_name: string | null;
          genre: string | null;
          mood: string | null;
          summary: string | null;
          manuscript_file_id: string | null;
          cover_file_id: string | null;
          status: Database["public"]["Enums"]["book_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          author_name?: string | null;
          genre?: string | null;
          mood?: string | null;
          summary?: string | null;
          manuscript_file_id?: string | null;
          cover_file_id?: string | null;
          status?: Database["public"]["Enums"]["book_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          author_name?: string | null;
          genre?: string | null;
          mood?: string | null;
          summary?: string | null;
          manuscript_file_id?: string | null;
          cover_file_id?: string | null;
          status?: Database["public"]["Enums"]["book_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "books_cover_file_id_fkey";
            columns: ["cover_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "books_manuscript_file_id_fkey";
            columns: ["manuscript_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      characters: {
        Row: {
          id: string;
          user_id: string;
          book_id: string | null;
          name: string;
          description: string | null;
          reference_file_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          book_id?: string | null;
          name: string;
          description?: string | null;
          reference_file_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          book_id?: string | null;
          name?: string;
          description?: string | null;
          reference_file_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "characters_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "characters_reference_file_id_fkey";
            columns: ["reference_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      connected_account_secrets: {
        Row: {
          id: string;
          connected_account_id: string;
          access_token: string | null;
          refresh_token: string | null;
          ciphertext: string | null;
          nonce: string | null;
          key_version: number | null;
          algorithm: string | null;
          encrypted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          connected_account_id: string;
          access_token?: string | null;
          refresh_token?: string | null;
          ciphertext?: string | null;
          nonce?: string | null;
          key_version?: number | null;
          algorithm?: string | null;
          encrypted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          connected_account_id?: string;
          access_token?: string | null;
          refresh_token?: string | null;
          ciphertext?: string | null;
          nonce?: string | null;
          key_version?: number | null;
          algorithm?: string | null;
          encrypted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "connected_account_secrets_connected_account_id_fkey";
            columns: ["connected_account_id"];
            isOneToOne: true;
            referencedRelation: "connected_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      connected_accounts: {
        Row: {
          id: string;
          user_id: string;
          platform: Database["public"]["Enums"]["social_platform"];
          handle: string;
          status: Database["public"]["Enums"]["connection_status"];
          expires_at: string | null;
          scopes: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          platform: Database["public"]["Enums"]["social_platform"];
          handle: string;
          status?: Database["public"]["Enums"]["connection_status"];
          expires_at?: string | null;
          scopes?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          platform?: Database["public"]["Enums"]["social_platform"];
          handle?: string;
          status?: Database["public"]["Enums"]["connection_status"];
          expires_at?: string | null;
          scopes?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      credit_transactions: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          kind: Database["public"]["Enums"]["credit_transaction_kind"];
          job_id: string | null;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          amount: number;
          kind: Database["public"]["Enums"]["credit_transaction_kind"];
          job_id?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          amount?: number;
          kind?: Database["public"]["Enums"]["credit_transaction_kind"];
          job_id?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "credit_transactions_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
        ];
      };
      credit_wallets: {
        Row: {
          id: string;
          user_id: string;
          balance: number;
          held: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          balance?: number;
          held?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          balance?: number;
          held?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      files: {
        Row: {
          id: string;
          user_id: string;
          kind: Database["public"]["Enums"]["file_kind"];
          storage_key: string;
          mime_type: string;
          size_bytes: number;
          width: number | null;
          height: number | null;
          duration_seconds: number | null;
          safety_status: Database["public"]["Enums"]["safety_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: Database["public"]["Enums"]["file_kind"];
          storage_key: string;
          mime_type: string;
          size_bytes: number;
          width?: number | null;
          height?: number | null;
          duration_seconds?: number | null;
          safety_status?: Database["public"]["Enums"]["safety_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: Database["public"]["Enums"]["file_kind"];
          storage_key?: string;
          mime_type?: string;
          size_bytes?: number;
          width?: number | null;
          height?: number | null;
          duration_seconds?: number | null;
          safety_status?: Database["public"]["Enums"]["safety_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      generation_request_cast: {
        Row: {
          id: string;
          generation_request_id: string;
          user_id: string;
          character_id: string | null;
          persona_id: string | null;
          display_name: string;
          role_in_scene: string | null;
          position: number;
          reference_file_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          generation_request_id: string;
          user_id: string;
          character_id?: string | null;
          persona_id?: string | null;
          display_name: string;
          role_in_scene?: string | null;
          position: number;
          reference_file_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          generation_request_id?: string;
          user_id?: string;
          character_id?: string | null;
          persona_id?: string | null;
          display_name?: string;
          role_in_scene?: string | null;
          position?: number;
          reference_file_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generation_request_cast_character_id_fkey";
            columns: ["character_id"];
            isOneToOne: false;
            referencedRelation: "characters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_request_cast_generation_request_id_fkey";
            columns: ["generation_request_id"];
            isOneToOne: false;
            referencedRelation: "generation_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_request_cast_persona_id_fkey";
            columns: ["persona_id"];
            isOneToOne: false;
            referencedRelation: "personas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_request_cast_reference_file_id_fkey";
            columns: ["reference_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      generation_requests: {
        Row: {
          id: string;
          user_id: string;
          audience: string;
          mode: Database["public"]["Enums"]["generation_mode"];
          status: Database["public"]["Enums"]["generation_request_status"];
          destination: Database["public"]["Enums"]["generation_destination"];
          title: string | null;
          positive_prompt: string;
          negative_prompt: string | null;
          style: string;
          aspect: string | null;
          duration_seconds: number | null;
          plan_code_snapshot: string | null;
          max_duration_seconds: number | null;
          edit_instruction: string | null;
          reference_character_id: string | null;
          reference_persona_id: string | null;
          reference_file_id: string | null;
          source_file_id: string | null;
          source_description: string | null;
          voice_id: string | null;
          voice_mode: string;
          voice_preset_code: string | null;
          voice_text: string | null;
          workflow_template_id: string | null;
          recipe_key: string | null;
          recipe_version: number | null;
          job_id: string | null;
          error_code: string | null;
          idempotency_key: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          audience: string;
          mode: Database["public"]["Enums"]["generation_mode"];
          status?: Database["public"]["Enums"]["generation_request_status"];
          destination?: Database["public"]["Enums"]["generation_destination"];
          title?: string | null;
          positive_prompt: string;
          negative_prompt?: string | null;
          style: string;
          aspect?: string | null;
          duration_seconds?: number | null;
          plan_code_snapshot?: string | null;
          max_duration_seconds?: number | null;
          edit_instruction?: string | null;
          reference_character_id?: string | null;
          reference_persona_id?: string | null;
          reference_file_id?: string | null;
          source_file_id?: string | null;
          source_description?: string | null;
          voice_id?: string | null;
          voice_mode?: string;
          voice_preset_code?: string | null;
          voice_text?: string | null;
          workflow_template_id?: string | null;
          recipe_key?: string | null;
          recipe_version?: number | null;
          job_id?: string | null;
          error_code?: string | null;
          idempotency_key?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          audience?: string;
          mode?: Database["public"]["Enums"]["generation_mode"];
          status?: Database["public"]["Enums"]["generation_request_status"];
          destination?: Database["public"]["Enums"]["generation_destination"];
          title?: string | null;
          positive_prompt?: string;
          negative_prompt?: string | null;
          style?: string;
          aspect?: string | null;
          duration_seconds?: number | null;
          plan_code_snapshot?: string | null;
          max_duration_seconds?: number | null;
          edit_instruction?: string | null;
          reference_character_id?: string | null;
          reference_persona_id?: string | null;
          reference_file_id?: string | null;
          source_file_id?: string | null;
          source_description?: string | null;
          voice_id?: string | null;
          voice_mode?: string;
          voice_preset_code?: string | null;
          voice_text?: string | null;
          workflow_template_id?: string | null;
          recipe_key?: string | null;
          recipe_version?: number | null;
          job_id?: string | null;
          error_code?: string | null;
          idempotency_key?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generation_requests_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_reference_character_id_fkey";
            columns: ["reference_character_id"];
            isOneToOne: false;
            referencedRelation: "characters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_reference_file_id_fkey";
            columns: ["reference_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_reference_persona_id_fkey";
            columns: ["reference_persona_id"];
            isOneToOne: false;
            referencedRelation: "personas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_source_file_id_fkey";
            columns: ["source_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_voice_id_fkey";
            columns: ["voice_id"];
            isOneToOne: false;
            referencedRelation: "voices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "generation_requests_workflow_template_id_fkey";
            columns: ["workflow_template_id"];
            isOneToOne: false;
            referencedRelation: "workflow_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      gpu_connection_secrets: {
        Row: {
          id: string;
          gpu_connection_id: string;
          api_key: string | null;
          ciphertext: string | null;
          nonce: string | null;
          key_version: number | null;
          algorithm: string | null;
          encrypted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          gpu_connection_id: string;
          api_key?: string | null;
          ciphertext?: string | null;
          nonce?: string | null;
          key_version?: number | null;
          algorithm?: string | null;
          encrypted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          gpu_connection_id?: string;
          api_key?: string | null;
          ciphertext?: string | null;
          nonce?: string | null;
          key_version?: number | null;
          algorithm?: string | null;
          encrypted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gpu_connection_secrets_gpu_connection_id_fkey";
            columns: ["gpu_connection_id"];
            isOneToOne: true;
            referencedRelation: "gpu_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      gpu_connections: {
        Row: {
          id: string;
          user_id: string;
          provider: Database["public"]["Enums"]["gpu_provider"];
          status: Database["public"]["Enums"]["connection_status"];
          endpoint_id: string | null;
          last_checked_at: string | null;
          display_name: string | null;
          last_error_code: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          provider: Database["public"]["Enums"]["gpu_provider"];
          status?: Database["public"]["Enums"]["connection_status"];
          endpoint_id?: string | null;
          last_checked_at?: string | null;
          display_name?: string | null;
          last_error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          provider?: Database["public"]["Enums"]["gpu_provider"];
          status?: Database["public"]["Enums"]["connection_status"];
          endpoint_id?: string | null;
          last_checked_at?: string | null;
          display_name?: string | null;
          last_error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      help_messages: {
        Row: {
          id: string;
          help_ticket_id: string;
          author_user_id: string | null;
          author_kind: Database["public"]["Enums"]["help_message_author"];
          body: string;
          is_internal_note: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          help_ticket_id: string;
          author_user_id?: string | null;
          author_kind: Database["public"]["Enums"]["help_message_author"];
          body: string;
          is_internal_note?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          help_ticket_id?: string;
          author_user_id?: string | null;
          author_kind?: Database["public"]["Enums"]["help_message_author"];
          body?: string;
          is_internal_note?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "help_messages_help_ticket_id_fkey";
            columns: ["help_ticket_id"];
            isOneToOne: false;
            referencedRelation: "help_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      help_tickets: {
        Row: {
          id: string;
          user_id: string;
          kind: Database["public"]["Enums"]["help_ticket_kind"];
          subject: string;
          status: Database["public"]["Enums"]["help_ticket_status"];
          priority: Database["public"]["Enums"]["help_priority"];
          page_path: string | null;
          job_id: string | null;
          story_plan_id: string | null;
          scheduled_post_id: string | null;
          power_source: Database["public"]["Enums"]["gpu_source"] | null;
          power_ready: boolean | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind?: Database["public"]["Enums"]["help_ticket_kind"];
          subject: string;
          status?: Database["public"]["Enums"]["help_ticket_status"];
          priority?: Database["public"]["Enums"]["help_priority"];
          page_path?: string | null;
          job_id?: string | null;
          story_plan_id?: string | null;
          scheduled_post_id?: string | null;
          power_source?: Database["public"]["Enums"]["gpu_source"] | null;
          power_ready?: boolean | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: Database["public"]["Enums"]["help_ticket_kind"];
          subject?: string;
          status?: Database["public"]["Enums"]["help_ticket_status"];
          priority?: Database["public"]["Enums"]["help_priority"];
          page_path?: string | null;
          job_id?: string | null;
          story_plan_id?: string | null;
          scheduled_post_id?: string | null;
          power_source?: Database["public"]["Enums"]["gpu_source"] | null;
          power_ready?: boolean | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "help_tickets_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "help_tickets_scheduled_post_id_fkey";
            columns: ["scheduled_post_id"];
            isOneToOne: false;
            referencedRelation: "scheduled_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "help_tickets_story_plan_id_fkey";
            columns: ["story_plan_id"];
            isOneToOne: false;
            referencedRelation: "story_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      idea_votes: {
        Row: {
          idea_id: string;
          user_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          idea_id: string;
          user_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          idea_id?: string;
          user_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "idea_votes_idea_id_fkey";
            columns: ["idea_id"];
            isOneToOne: false;
            referencedRelation: "ideas";
            referencedColumns: ["id"];
          },
        ];
      };
      ideas: {
        Row: {
          id: string;
          user_id: string;
          audience: Database["public"]["Enums"]["user_role"] | null;
          title: string;
          body: string;
          status: Database["public"]["Enums"]["idea_status"];
          vote_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          audience?: Database["public"]["Enums"]["user_role"] | null;
          title: string;
          body?: string;
          status?: Database["public"]["Enums"]["idea_status"];
          vote_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          audience?: Database["public"]["Enums"]["user_role"] | null;
          title?: string;
          body?: string;
          status?: Database["public"]["Enums"]["idea_status"];
          vote_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      jobs: {
        Row: {
          id: string;
          user_id: string;
          project_id: string | null;
          scene_id: string | null;
          workflow_template_id: string | null;
          kind: Database["public"]["Enums"]["job_kind"];
          status: Database["public"]["Enums"]["job_status"];
          gpu_source: Database["public"]["Enums"]["gpu_source"];
          priority: number;
          attempt_count: number;
          input: Json;
          output_file_id: string | null;
          external_id: string | null;
          gpu_seconds: number;
          cost_usd: number;
          credits_held: number;
          credits_charged: number;
          error_message: string | null;
          started_at: string | null;
          finished_at: string | null;
          story_day_id: string | null;
          pc_helper_id: string | null;
          gpu_connection_id: string | null;
          max_attempts: number;
          lease_owner: string | null;
          lease_expires_at: string | null;
          idempotency_key: string | null;
          error_code: string | null;
          recipe_version: number | null;
          workflow_snapshot: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          project_id?: string | null;
          scene_id?: string | null;
          workflow_template_id?: string | null;
          kind: Database["public"]["Enums"]["job_kind"];
          status?: Database["public"]["Enums"]["job_status"];
          gpu_source?: Database["public"]["Enums"]["gpu_source"];
          priority?: number;
          attempt_count?: number;
          input?: Json;
          output_file_id?: string | null;
          external_id?: string | null;
          gpu_seconds?: number;
          cost_usd?: number;
          credits_held?: number;
          credits_charged?: number;
          error_message?: string | null;
          started_at?: string | null;
          finished_at?: string | null;
          story_day_id?: string | null;
          pc_helper_id?: string | null;
          gpu_connection_id?: string | null;
          max_attempts?: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          idempotency_key?: string | null;
          error_code?: string | null;
          recipe_version?: number | null;
          workflow_snapshot?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          project_id?: string | null;
          scene_id?: string | null;
          workflow_template_id?: string | null;
          kind?: Database["public"]["Enums"]["job_kind"];
          status?: Database["public"]["Enums"]["job_status"];
          gpu_source?: Database["public"]["Enums"]["gpu_source"];
          priority?: number;
          attempt_count?: number;
          input?: Json;
          output_file_id?: string | null;
          external_id?: string | null;
          gpu_seconds?: number;
          cost_usd?: number;
          credits_held?: number;
          credits_charged?: number;
          error_message?: string | null;
          started_at?: string | null;
          finished_at?: string | null;
          story_day_id?: string | null;
          pc_helper_id?: string | null;
          gpu_connection_id?: string | null;
          max_attempts?: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          idempotency_key?: string | null;
          error_code?: string | null;
          recipe_version?: number | null;
          workflow_snapshot?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "jobs_output_file_id_fkey";
            columns: ["output_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_scene_id_fkey";
            columns: ["scene_id"];
            isOneToOne: false;
            referencedRelation: "scenes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_workflow_template_id_fkey";
            columns: ["workflow_template_id"];
            isOneToOne: false;
            referencedRelation: "workflow_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_gpu_connection_id_fkey";
            columns: ["gpu_connection_id"];
            isOneToOne: false;
            referencedRelation: "gpu_connections";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_pc_helper_id_fkey";
            columns: ["pc_helper_id"];
            isOneToOne: false;
            referencedRelation: "pc_helpers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_story_day_id_fkey";
            columns: ["story_day_id"];
            isOneToOne: false;
            referencedRelation: "story_days";
            referencedColumns: ["id"];
          },
        ];
      };
      link_clicks: {
        Row: {
          id: string;
          tracked_link_id: string;
          user_id: string;
          kind: Database["public"]["Enums"]["link_event_kind"];
          clicked_at: string;
          referrer_host: string | null;
          user_agent_family: string | null;
          country_code: string | null;
          is_bot: boolean;
          conversion_value: number | null;
          conversion_currency: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tracked_link_id: string;
          user_id: string;
          kind?: Database["public"]["Enums"]["link_event_kind"];
          clicked_at?: string;
          referrer_host?: string | null;
          user_agent_family?: string | null;
          country_code?: string | null;
          is_bot?: boolean;
          conversion_value?: number | null;
          conversion_currency?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tracked_link_id?: string;
          user_id?: string;
          kind?: Database["public"]["Enums"]["link_event_kind"];
          clicked_at?: string;
          referrer_host?: string | null;
          user_agent_family?: string | null;
          country_code?: string | null;
          is_bot?: boolean;
          conversion_value?: number | null;
          conversion_currency?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "link_clicks_tracked_link_id_fkey";
            columns: ["tracked_link_id"];
            isOneToOne: false;
            referencedRelation: "tracked_links";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          user_id: string;
          subscription_id: string | null;
          provider: string | null;
          provider_payment_id: string | null;
          status: Database["public"]["Enums"]["payment_status"];
          amount_cents: number;
          currency: string;
          paid_at: string | null;
          failure_code: string | null;
          failure_message: string | null;
          receipt_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          subscription_id?: string | null;
          provider?: string | null;
          provider_payment_id?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
          amount_cents: number;
          currency: string;
          paid_at?: string | null;
          failure_code?: string | null;
          failure_message?: string | null;
          receipt_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          subscription_id?: string | null;
          provider?: string | null;
          provider_payment_id?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
          amount_cents?: number;
          currency?: string;
          paid_at?: string | null;
          failure_code?: string | null;
          failure_message?: string | null;
          receipt_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      pc_helper_pairing_codes: {
        Row: {
          id: string;
          pc_helper_id: string;
          user_id: string;
          code_hash: string;
          expires_at: string;
          attempt_count: number;
          consumed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pc_helper_id: string;
          user_id: string;
          code_hash: string;
          expires_at: string;
          attempt_count?: number;
          consumed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pc_helper_id?: string;
          user_id?: string;
          code_hash?: string;
          expires_at?: string;
          attempt_count?: number;
          consumed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pc_helper_pairing_codes_pc_helper_id_fkey";
            columns: ["pc_helper_id"];
            isOneToOne: false;
            referencedRelation: "pc_helpers";
            referencedColumns: ["id"];
          },
        ];
      };
      pc_helpers: {
        Row: {
          id: string;
          user_id: string;
          gpu_connection_id: string | null;
          name: string;
          app_version: string | null;
          operating_system: string | null;
          comfyui_version: string | null;
          recipe_version: number | null;
          status: Database["public"]["Enums"]["pc_helper_status"];
          is_ready: boolean;
          gpu_name: string | null;
          gpu_vram_mb: number | null;
          last_seen_at: string | null;
          paired_at: string | null;
          revoked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          gpu_connection_id?: string | null;
          name: string;
          app_version?: string | null;
          operating_system?: string | null;
          comfyui_version?: string | null;
          recipe_version?: number | null;
          status?: Database["public"]["Enums"]["pc_helper_status"];
          is_ready?: boolean;
          gpu_name?: string | null;
          gpu_vram_mb?: number | null;
          last_seen_at?: string | null;
          paired_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          gpu_connection_id?: string | null;
          name?: string;
          app_version?: string | null;
          operating_system?: string | null;
          comfyui_version?: string | null;
          recipe_version?: number | null;
          status?: Database["public"]["Enums"]["pc_helper_status"];
          is_ready?: boolean;
          gpu_name?: string | null;
          gpu_vram_mb?: number | null;
          last_seen_at?: string | null;
          paired_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pc_helpers_gpu_connection_id_fkey";
            columns: ["gpu_connection_id"];
            isOneToOne: true;
            referencedRelation: "gpu_connections";
            referencedColumns: ["id"];
          },
        ];
      };
      pc_helper_tokens: {
        Row: {
          id: string;
          pc_helper_id: string;
          user_id: string;
          token_hash: string;
          last_used_at: string | null;
          revoked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          pc_helper_id: string;
          user_id: string;
          token_hash: string;
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          pc_helper_id?: string;
          user_id?: string;
          token_hash?: string;
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pc_helper_tokens_pc_helper_id_fkey";
            columns: ["pc_helper_id"];
            isOneToOne: true;
            referencedRelation: "pc_helpers";
            referencedColumns: ["id"];
          },
        ];
      };
      personas: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          kind: Database["public"]["Enums"]["persona_kind"];
          look_description: string | null;
          reference_file_id: string | null;
          approval_status: Database["public"]["Enums"]["approval_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          kind: Database["public"]["Enums"]["persona_kind"];
          look_description?: string | null;
          reference_file_id?: string | null;
          approval_status?: Database["public"]["Enums"]["approval_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          kind?: Database["public"]["Enums"]["persona_kind"];
          look_description?: string | null;
          reference_file_id?: string | null;
          approval_status?: Database["public"]["Enums"]["approval_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "personas_reference_file_id_fkey";
            columns: ["reference_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      post_targets: {
        Row: {
          id: string;
          user_id: string;
          scheduled_post_id: string;
          connected_account_id: string | null;
          platform: Database["public"]["Enums"]["social_platform"];
          status: Database["public"]["Enums"]["post_target_status"];
          scheduled_at: string | null;
          posted_at: string | null;
          post_url: string | null;
          external_post_id: string | null;
          attempt_count: number;
          max_attempts: number;
          lease_owner: string | null;
          lease_expires_at: string | null;
          idempotency_key: string;
          error_code: string | null;
          error_message: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          scheduled_post_id: string;
          connected_account_id?: string | null;
          platform: Database["public"]["Enums"]["social_platform"];
          status?: Database["public"]["Enums"]["post_target_status"];
          scheduled_at?: string | null;
          posted_at?: string | null;
          post_url?: string | null;
          external_post_id?: string | null;
          attempt_count?: number;
          max_attempts?: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          idempotency_key: string;
          error_code?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          scheduled_post_id?: string;
          connected_account_id?: string | null;
          platform?: Database["public"]["Enums"]["social_platform"];
          status?: Database["public"]["Enums"]["post_target_status"];
          scheduled_at?: string | null;
          posted_at?: string | null;
          post_url?: string | null;
          external_post_id?: string | null;
          attempt_count?: number;
          max_attempts?: number;
          lease_owner?: string | null;
          lease_expires_at?: string | null;
          idempotency_key?: string;
          error_code?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_targets_connected_account_id_fkey";
            columns: ["connected_account_id"];
            isOneToOne: false;
            referencedRelation: "connected_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "post_targets_scheduled_post_id_fkey";
            columns: ["scheduled_post_id"];
            isOneToOne: false;
            referencedRelation: "scheduled_posts";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          role: Database["public"]["Enums"]["user_role"] | null;
          is_admin: boolean;
          time_zone: string;
          plan: string;
          age_confirmed: boolean;
          id_check_status: Database["public"]["Enums"]["id_check_status"];
          created_at: string;
          updated_at: string;
          age_confirmed_at: string | null;
          account_status: Database["public"]["Enums"]["account_status"];
          warning_count: number;
          blocked_reason: string | null;
          blocked_at: string | null;
          closed_at: string | null;
          delete_requested_at: string | null;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"] | null;
          is_admin?: boolean;
          time_zone?: string;
          plan?: string;
          age_confirmed?: boolean;
          id_check_status?: Database["public"]["Enums"]["id_check_status"];
          created_at?: string;
          updated_at?: string;
          age_confirmed_at?: string | null;
          account_status?: Database["public"]["Enums"]["account_status"];
          warning_count?: number;
          blocked_reason?: string | null;
          blocked_at?: string | null;
          closed_at?: string | null;
          delete_requested_at?: string | null;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          role?: Database["public"]["Enums"]["user_role"] | null;
          is_admin?: boolean;
          time_zone?: string;
          plan?: string;
          age_confirmed?: boolean;
          id_check_status?: Database["public"]["Enums"]["id_check_status"];
          created_at?: string;
          updated_at?: string;
          age_confirmed_at?: string | null;
          account_status?: Database["public"]["Enums"]["account_status"];
          warning_count?: number;
          blocked_reason?: string | null;
          blocked_at?: string | null;
          closed_at?: string | null;
          delete_requested_at?: string | null;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          user_id: string;
          kind: Database["public"]["Enums"]["project_kind"];
          title: string;
          status: Database["public"]["Enums"]["project_status"];
          target_length_seconds: number | null;
          aspect_ratio: Database["public"]["Enums"]["aspect_ratio"] | null;
          current_step: string | null;
          book_id: string | null;
          persona_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: Database["public"]["Enums"]["project_kind"];
          title: string;
          status?: Database["public"]["Enums"]["project_status"];
          target_length_seconds?: number | null;
          aspect_ratio?: Database["public"]["Enums"]["aspect_ratio"] | null;
          current_step?: string | null;
          book_id?: string | null;
          persona_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: Database["public"]["Enums"]["project_kind"];
          title?: string;
          status?: Database["public"]["Enums"]["project_status"];
          target_length_seconds?: number | null;
          aspect_ratio?: Database["public"]["Enums"]["aspect_ratio"] | null;
          current_step?: string | null;
          book_id?: string | null;
          persona_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_persona_id_fkey";
            columns: ["persona_id"];
            isOneToOne: false;
            referencedRelation: "personas";
            referencedColumns: ["id"];
          },
        ];
      };
      recipe_test_results: {
        Row: {
          id: string;
          workflow_template_id: string;
          tested_by: string | null;
          status: Database["public"]["Enums"]["recipe_test_status"];
          total_videos: number;
          good_videos: number;
          failed_videos: number;
          average_seconds: number | null;
          total_cost_usd: number;
          notes: string | null;
          started_at: string | null;
          finished_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workflow_template_id: string;
          tested_by?: string | null;
          status?: Database["public"]["Enums"]["recipe_test_status"];
          total_videos?: number;
          good_videos?: number;
          failed_videos?: number;
          average_seconds?: number | null;
          total_cost_usd?: number;
          notes?: string | null;
          started_at?: string | null;
          finished_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          workflow_template_id?: string;
          tested_by?: string | null;
          status?: Database["public"]["Enums"]["recipe_test_status"];
          total_videos?: number;
          good_videos?: number;
          failed_videos?: number;
          average_seconds?: number | null;
          total_cost_usd?: number;
          notes?: string | null;
          started_at?: string | null;
          finished_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recipe_test_results_workflow_template_id_fkey";
            columns: ["workflow_template_id"];
            isOneToOne: false;
            referencedRelation: "workflow_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      refunds: {
        Row: {
          id: string;
          payment_id: string;
          user_id: string;
          provider: string | null;
          provider_refund_id: string | null;
          status: Database["public"]["Enums"]["refund_status"];
          amount_cents: number;
          currency: string;
          reason: string | null;
          processed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          payment_id: string;
          user_id: string;
          provider?: string | null;
          provider_refund_id?: string | null;
          status?: Database["public"]["Enums"]["refund_status"];
          amount_cents: number;
          currency: string;
          reason?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          payment_id?: string;
          user_id?: string;
          provider?: string | null;
          provider_refund_id?: string | null;
          status?: Database["public"]["Enums"]["refund_status"];
          amount_cents?: number;
          currency?: string;
          reason?: string | null;
          processed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "refunds_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      safety_reports: {
        Row: {
          id: string;
          reporter_user_id: string | null;
          subject_user_id: string | null;
          file_id: string | null;
          project_id: string | null;
          persona_id: string | null;
          scheduled_post_id: string | null;
          post_target_id: string | null;
          story_plan_id: string | null;
          job_id: string | null;
          voice_id: string | null;
          reason_code: string;
          details: string | null;
          status: Database["public"]["Enums"]["safety_report_status"];
          decision: Database["public"]["Enums"]["safety_decision"] | null;
          decision_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          reporter_user_id?: string | null;
          subject_user_id?: string | null;
          file_id?: string | null;
          project_id?: string | null;
          persona_id?: string | null;
          scheduled_post_id?: string | null;
          post_target_id?: string | null;
          story_plan_id?: string | null;
          job_id?: string | null;
          voice_id?: string | null;
          reason_code: string;
          details?: string | null;
          status?: Database["public"]["Enums"]["safety_report_status"];
          decision?: Database["public"]["Enums"]["safety_decision"] | null;
          decision_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          reporter_user_id?: string | null;
          subject_user_id?: string | null;
          file_id?: string | null;
          project_id?: string | null;
          persona_id?: string | null;
          scheduled_post_id?: string | null;
          post_target_id?: string | null;
          story_plan_id?: string | null;
          job_id?: string | null;
          voice_id?: string | null;
          reason_code?: string;
          details?: string | null;
          status?: Database["public"]["Enums"]["safety_report_status"];
          decision?: Database["public"]["Enums"]["safety_decision"] | null;
          decision_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "safety_reports_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_persona_id_fkey";
            columns: ["persona_id"];
            isOneToOne: false;
            referencedRelation: "personas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_post_target_id_fkey";
            columns: ["post_target_id"];
            isOneToOne: false;
            referencedRelation: "post_targets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_scheduled_post_id_fkey";
            columns: ["scheduled_post_id"];
            isOneToOne: false;
            referencedRelation: "scheduled_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_story_plan_id_fkey";
            columns: ["story_plan_id"];
            isOneToOne: false;
            referencedRelation: "story_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "safety_reports_voice_id_fkey";
            columns: ["voice_id"];
            isOneToOne: false;
            referencedRelation: "voices";
            referencedColumns: ["id"];
          },
        ];
      };
      scenes: {
        Row: {
          id: string;
          user_id: string;
          project_id: string;
          position: number;
          prompt: string | null;
          voiceover_line: string | null;
          length_seconds: number | null;
          keyframe_file_id: string | null;
          video_file_id: string | null;
          status: Database["public"]["Enums"]["scene_status"];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          project_id: string;
          position: number;
          prompt?: string | null;
          voiceover_line?: string | null;
          length_seconds?: number | null;
          keyframe_file_id?: string | null;
          video_file_id?: string | null;
          status?: Database["public"]["Enums"]["scene_status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          project_id?: string;
          position?: number;
          prompt?: string | null;
          voiceover_line?: string | null;
          length_seconds?: number | null;
          keyframe_file_id?: string | null;
          video_file_id?: string | null;
          status?: Database["public"]["Enums"]["scene_status"];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scenes_keyframe_file_id_fkey";
            columns: ["keyframe_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scenes_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scenes_video_file_id_fkey";
            columns: ["video_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduled_posts: {
        Row: {
          id: string;
          user_id: string;
          file_id: string | null;
          caption: string;
          hashtags: string[];
          platforms: Database["public"]["Enums"]["social_platform"][];
          scheduled_at: string | null;
          time_zone: string;
          status: Database["public"]["Enums"]["post_status"];
          safety_status: Database["public"]["Enums"]["safety_status"];
          post_url: string | null;
          error_message: string | null;
          story_day_id: string | null;
          tracked_link_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          file_id?: string | null;
          caption?: string;
          hashtags?: string[];
          platforms?: Database["public"]["Enums"]["social_platform"][];
          scheduled_at?: string | null;
          time_zone?: string;
          status?: Database["public"]["Enums"]["post_status"];
          safety_status?: Database["public"]["Enums"]["safety_status"];
          post_url?: string | null;
          error_message?: string | null;
          story_day_id?: string | null;
          tracked_link_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          file_id?: string | null;
          caption?: string;
          hashtags?: string[];
          platforms?: Database["public"]["Enums"]["social_platform"][];
          scheduled_at?: string | null;
          time_zone?: string;
          status?: Database["public"]["Enums"]["post_status"];
          safety_status?: Database["public"]["Enums"]["safety_status"];
          post_url?: string | null;
          error_message?: string | null;
          story_day_id?: string | null;
          tracked_link_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scheduled_posts_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_posts_story_day_id_fkey";
            columns: ["story_day_id"];
            isOneToOne: false;
            referencedRelation: "story_days";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_posts_tracked_link_id_fkey";
            columns: ["tracked_link_id"];
            isOneToOne: false;
            referencedRelation: "tracked_links";
            referencedColumns: ["id"];
          },
        ];
      };
      story_days: {
        Row: {
          id: string;
          user_id: string;
          story_plan_id: string;
          day_number: number;
          scheduled_for: string | null;
          title: string | null;
          scene_prompt: string | null;
          voiceover_line: string | null;
          hook: string | null;
          caption: string;
          hashtags: string[];
          status: Database["public"]["Enums"]["story_day_status"];
          project_id: string | null;
          scene_id: string | null;
          file_id: string | null;
          scheduled_post_id: string | null;
          approved_at: string | null;
          tracked_link_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          story_plan_id: string;
          day_number: number;
          scheduled_for?: string | null;
          title?: string | null;
          scene_prompt?: string | null;
          voiceover_line?: string | null;
          hook?: string | null;
          caption?: string;
          hashtags?: string[];
          status?: Database["public"]["Enums"]["story_day_status"];
          project_id?: string | null;
          scene_id?: string | null;
          file_id?: string | null;
          scheduled_post_id?: string | null;
          approved_at?: string | null;
          tracked_link_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          story_plan_id?: string;
          day_number?: number;
          scheduled_for?: string | null;
          title?: string | null;
          scene_prompt?: string | null;
          voiceover_line?: string | null;
          hook?: string | null;
          caption?: string;
          hashtags?: string[];
          status?: Database["public"]["Enums"]["story_day_status"];
          project_id?: string | null;
          scene_id?: string | null;
          file_id?: string | null;
          scheduled_post_id?: string | null;
          approved_at?: string | null;
          tracked_link_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "story_days_file_id_fkey";
            columns: ["file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_days_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_days_scene_id_fkey";
            columns: ["scene_id"];
            isOneToOne: false;
            referencedRelation: "scenes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_days_scheduled_post_id_fkey";
            columns: ["scheduled_post_id"];
            isOneToOne: false;
            referencedRelation: "scheduled_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_days_story_plan_id_fkey";
            columns: ["story_plan_id"];
            isOneToOne: false;
            referencedRelation: "story_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_days_tracked_link_id_fkey";
            columns: ["tracked_link_id"];
            isOneToOne: false;
            referencedRelation: "tracked_links";
            referencedColumns: ["id"];
          },
        ];
      };
      story_plans: {
        Row: {
          id: string;
          user_id: string;
          audience: Database["public"]["Enums"]["user_role"];
          goal: Database["public"]["Enums"]["story_goal"];
          title: string;
          book_id: string | null;
          character_id: string | null;
          persona_id: string | null;
          project_id: string | null;
          workflow_template_id: string | null;
          recipe_version: number | null;
          destination_url: string | null;
          status: Database["public"]["Enums"]["story_plan_status"];
          starts_on: string | null;
          ends_on: string | null;
          planned_days: number;
          time_zone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          audience: Database["public"]["Enums"]["user_role"];
          goal: Database["public"]["Enums"]["story_goal"];
          title: string;
          book_id?: string | null;
          character_id?: string | null;
          persona_id?: string | null;
          project_id?: string | null;
          workflow_template_id?: string | null;
          recipe_version?: number | null;
          destination_url?: string | null;
          status?: Database["public"]["Enums"]["story_plan_status"];
          starts_on?: string | null;
          ends_on?: string | null;
          planned_days?: number;
          time_zone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          audience?: Database["public"]["Enums"]["user_role"];
          goal?: Database["public"]["Enums"]["story_goal"];
          title?: string;
          book_id?: string | null;
          character_id?: string | null;
          persona_id?: string | null;
          project_id?: string | null;
          workflow_template_id?: string | null;
          recipe_version?: number | null;
          destination_url?: string | null;
          status?: Database["public"]["Enums"]["story_plan_status"];
          starts_on?: string | null;
          ends_on?: string | null;
          planned_days?: number;
          time_zone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "story_plans_book_id_fkey";
            columns: ["book_id"];
            isOneToOne: false;
            referencedRelation: "books";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_plans_character_id_fkey";
            columns: ["character_id"];
            isOneToOne: false;
            referencedRelation: "characters";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_plans_persona_id_fkey";
            columns: ["persona_id"];
            isOneToOne: false;
            referencedRelation: "personas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_plans_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "story_plans_workflow_template_id_fkey";
            columns: ["workflow_template_id"];
            isOneToOne: false;
            referencedRelation: "workflow_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      subscription_plans: {
        Row: {
          id: string;
          code: string;
          name: string;
          description: string | null;
          billing_interval: Database["public"]["Enums"]["billing_interval"];
          price_cents: number;
          currency: string;
          trial_days: number;
          story_plan_limit: number | null;
          ai_helper_daily_limit: number | null;
          connected_account_limit: number | null;
          provider: string | null;
          provider_product_id: string | null;
          provider_price_id: string | null;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          description?: string | null;
          billing_interval?: Database["public"]["Enums"]["billing_interval"];
          price_cents?: number;
          currency?: string;
          trial_days?: number;
          story_plan_limit?: number | null;
          ai_helper_daily_limit?: number | null;
          connected_account_limit?: number | null;
          provider?: string | null;
          provider_product_id?: string | null;
          provider_price_id?: string | null;
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          name?: string;
          description?: string | null;
          billing_interval?: Database["public"]["Enums"]["billing_interval"];
          price_cents?: number;
          currency?: string;
          trial_days?: number;
          story_plan_limit?: number | null;
          ai_helper_daily_limit?: number | null;
          connected_account_limit?: number | null;
          provider?: string | null;
          provider_product_id?: string | null;
          provider_price_id?: string | null;
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          subscription_plan_id: string;
          status: Database["public"]["Enums"]["subscription_status"];
          provider: string | null;
          provider_customer_id: string | null;
          provider_subscription_id: string | null;
          current_period_start: string | null;
          current_period_end: string | null;
          trial_ends_at: string | null;
          cancel_at_period_end: boolean;
          cancelled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          subscription_plan_id: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          provider?: string | null;
          provider_customer_id?: string | null;
          provider_subscription_id?: string | null;
          current_period_start?: string | null;
          current_period_end?: string | null;
          trial_ends_at?: string | null;
          cancel_at_period_end?: boolean;
          cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          subscription_plan_id?: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          provider?: string | null;
          provider_customer_id?: string | null;
          provider_subscription_id?: string | null;
          current_period_start?: string | null;
          current_period_end?: string | null;
          trial_ends_at?: string | null;
          cancel_at_period_end?: boolean;
          cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_subscription_plan_id_fkey";
            columns: ["subscription_plan_id"];
            isOneToOne: false;
            referencedRelation: "subscription_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      tracked_links: {
        Row: {
          id: string;
          user_id: string;
          code: string;
          destination_url: string;
          status: Database["public"]["Enums"]["tracked_link_status"];
          story_plan_id: string | null;
          story_day_id: string | null;
          scheduled_post_id: string | null;
          click_count: number;
          conversion_count: number;
          last_clicked_at: string | null;
          expires_at: string | null;
          post_target_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          code: string;
          destination_url: string;
          status?: Database["public"]["Enums"]["tracked_link_status"];
          story_plan_id?: string | null;
          story_day_id?: string | null;
          scheduled_post_id?: string | null;
          click_count?: number;
          conversion_count?: number;
          last_clicked_at?: string | null;
          expires_at?: string | null;
          post_target_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          code?: string;
          destination_url?: string;
          status?: Database["public"]["Enums"]["tracked_link_status"];
          story_plan_id?: string | null;
          story_day_id?: string | null;
          scheduled_post_id?: string | null;
          click_count?: number;
          conversion_count?: number;
          last_clicked_at?: string | null;
          expires_at?: string | null;
          post_target_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tracked_links_post_target_id_fkey";
            columns: ["post_target_id"];
            isOneToOne: false;
            referencedRelation: "post_targets";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tracked_links_scheduled_post_id_fkey";
            columns: ["scheduled_post_id"];
            isOneToOne: false;
            referencedRelation: "scheduled_posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tracked_links_story_day_id_fkey";
            columns: ["story_day_id"];
            isOneToOne: false;
            referencedRelation: "story_days";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tracked_links_story_plan_id_fkey";
            columns: ["story_plan_id"];
            isOneToOne: false;
            referencedRelation: "story_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          user_id: string;
          role: Database["public"]["Enums"]["user_role"];
          is_primary: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          role: Database["public"]["Enums"]["user_role"];
          is_primary?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          role?: Database["public"]["Enums"]["user_role"];
          is_primary?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      voices: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          kind: Database["public"]["Enums"]["voice_kind"];
          status: Database["public"]["Enums"]["voice_status"];
          ownership_basis: Database["public"]["Enums"]["voice_ownership_basis"];
          language: string | null;
          description: string | null;
          consent_attested_at: string | null;
          consent_statement_version: string | null;
          sample_file_id: string | null;
          sample_metadata: Json;
          provider: string | null;
          provider_voice_id: string | null;
          preset_code: string | null;
          designed_presentation: string | null;
          designed_age_feel: string | null;
          designed_tone: string | null;
          designed_speed: string | null;
          designed_strength: string | null;
          designed_accent: string | null;
          blocked_reason: string | null;
          blocked_at: string | null;
          blocked_by: string | null;
          deleted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          kind: Database["public"]["Enums"]["voice_kind"];
          status?: Database["public"]["Enums"]["voice_status"];
          ownership_basis: Database["public"]["Enums"]["voice_ownership_basis"];
          language?: string | null;
          description?: string | null;
          consent_attested_at?: string | null;
          consent_statement_version?: string | null;
          sample_file_id?: string | null;
          sample_metadata?: Json;
          provider?: string | null;
          provider_voice_id?: string | null;
          preset_code?: string | null;
          designed_presentation?: string | null;
          designed_age_feel?: string | null;
          designed_tone?: string | null;
          designed_speed?: string | null;
          designed_strength?: string | null;
          designed_accent?: string | null;
          blocked_reason?: string | null;
          blocked_at?: string | null;
          blocked_by?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          kind?: Database["public"]["Enums"]["voice_kind"];
          status?: Database["public"]["Enums"]["voice_status"];
          ownership_basis?: Database["public"]["Enums"]["voice_ownership_basis"];
          language?: string | null;
          description?: string | null;
          consent_attested_at?: string | null;
          consent_statement_version?: string | null;
          sample_file_id?: string | null;
          sample_metadata?: Json;
          provider?: string | null;
          provider_voice_id?: string | null;
          preset_code?: string | null;
          designed_presentation?: string | null;
          designed_age_feel?: string | null;
          designed_tone?: string | null;
          designed_speed?: string | null;
          designed_strength?: string | null;
          designed_accent?: string | null;
          blocked_reason?: string | null;
          blocked_at?: string | null;
          blocked_by?: string | null;
          deleted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voices_blocked_by_fkey";
            columns: ["blocked_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "voices_sample_file_id_fkey";
            columns: ["sample_file_id"];
            isOneToOne: false;
            referencedRelation: "files";
            referencedColumns: ["id"];
          },
        ];
      };
      workflow_templates: {
        Row: {
          id: string;
          name: string;
          kind: Database["public"]["Enums"]["workflow_kind"];
          version: number;
          workflow: Json;
          input_map: Json;
          is_active: boolean;
          recipe_key: string | null;
          status: Database["public"]["Enums"]["recipe_status"];
          model_manifest: Json;
          min_helper_version: string | null;
          locked_at: string | null;
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          kind: Database["public"]["Enums"]["workflow_kind"];
          version?: number;
          workflow: Json;
          input_map?: Json;
          is_active?: boolean;
          recipe_key?: string | null;
          status?: Database["public"]["Enums"]["recipe_status"];
          model_manifest?: Json;
          min_helper_version?: string | null;
          locked_at?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          kind?: Database["public"]["Enums"]["workflow_kind"];
          version?: number;
          workflow?: Json;
          input_map?: Json;
          is_active?: boolean;
          recipe_key?: string | null;
          status?: Database["public"]["Enums"]["recipe_status"];
          model_manifest?: Json;
          min_helper_version?: string | null;
          locked_at?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_admin: {
        Args: never;
        Returns: boolean;
      };
      owns_ai_helper_chat: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_book: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_character: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_connected_account: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_connected_account_for_platform: {
        Args: { target_id: string; target_platform: Database["public"]["Enums"]["social_platform"] };
        Returns: boolean;
      };
      owns_file: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_gpu_connection: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_help_ticket: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_job: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_pc_helper: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_post_target: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_persona: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_project: {
        Args: { target_id: string };
        Returns: boolean;
      };
    };
      owns_scene: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_scheduled_post: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_story_day: {
        Args: { target_id: string };
        Returns: boolean;
      };
      owns_story_plan: {
        Args: { target_id: string };
        Returns: boolean;
      };
    Enums: {
      account_status: "active" | "warned" | "blocked" | "closed";
      ai_helper_message_role: "user" | "assistant" | "system";
      ai_helper_purpose: "prompt" | "story" | "caption" | "problem" | "other";
      approval_status: "pending" | "approved" | "rejected";
      aspect_ratio: "16:9" | "9:16" | "1:1" | "4:5";
      billing_interval: "month" | "year";
      book_status: "draft" | "ready" | "archived";
      connection_status: "pending" | "active" | "expired" | "error" | "revoked";
      credit_transaction_kind:
        | "purchase"
        | "hold"
        | "charge"
        | "release"
        | "refund"
        | "grant";
      file_kind:
        | "manuscript"
        | "cover"
        | "reference_image"
        | "keyframe"
        | "video_clip"
        | "final_video"
        | "image"
        | "audio"
        | "other";
      generation_destination: "standard" | "public_promo" | "fanvue_only";
      generation_mode:
        | "text_to_image"
        | "image_to_image"
        | "text_to_video"
        | "image_to_video"
        | "video_to_video";
      generation_request_status:
        | "draft"
        | "waiting_setup"
        | "queued"
        | "running"
        | "succeeded"
        | "failed"
        | "cancelled";
      gpu_provider: "runpod" | "own_pc";
      gpu_source: "site" | "own_runpod" | "own_pc";
      help_message_author: "user" | "admin" | "system";
      help_priority: "low" | "normal" | "high";
      help_ticket_kind: "help" | "money" | "other";
      help_ticket_status:
        | "open"
        | "waiting_user"
        | "waiting_admin"
        | "resolved"
        | "closed";
      id_check_status: "not_started" | "pending" | "passed" | "failed";
      idea_status: "open" | "planned" | "building" | "done" | "declined";
      job_kind: "image" | "video_shot" | "assemble";
      job_status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
      link_event_kind: "click" | "conversion";
      payment_status:
        | "pending"
        | "succeeded"
        | "failed"
        | "refunded"
        | "partially_refunded"
        | "cancelled";
      pc_helper_status: "pending" | "ready" | "offline" | "error" | "revoked";
      persona_kind: "verified_self" | "ai_character";
      post_status: "draft" | "scheduled" | "posting" | "posted" | "failed";
      post_target_status:
        | "draft"
        | "scheduled"
        | "posting"
        | "posted"
        | "failed"
        | "cancelled";
      project_kind:
        | "trailer"
        | "short_video"
        | "image_post"
        | "carousel"
        | "thumbnail"
        | "feed_post"
        | "paid_set"
        | "clip"
        | "teaser";
      project_status: "draft" | "in_progress" | "completed" | "archived";
      recipe_status: "draft" | "testing" | "live" | "paused" | "retired";
      recipe_test_status: "running" | "passed" | "failed" | "cancelled";
      refund_status: "pending" | "succeeded" | "failed" | "cancelled";
      safety_decision: "allow" | "block" | "warn" | "close_account" | "no_action";
      safety_report_status:
        | "open"
        | "reviewing"
        | "allowed"
        | "blocked"
        | "warned"
        | "closed";
      safety_status: "not_checked" | "passed" | "held" | "blocked";
      scene_status: "draft" | "generating" | "ready" | "failed";
      social_platform:
        | "instagram"
        | "tiktok"
        | "youtube"
        | "facebook"
        | "x"
        | "fanvue"
        | "linkedin"
        | "reddit";
      story_day_status:
        | "draft"
        | "generating"
        | "ready"
        | "approved"
        | "scheduled"
        | "posted"
        | "failed"
        | "skipped";
      story_goal: "book_sales" | "followers" | "paid_fans";
      story_plan_status: "draft" | "active" | "paused" | "completed" | "archived";
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "cancelled"
        | "expired"
        | "incomplete";
      tracked_link_status: "active" | "disabled";
      user_role: "author" | "creator" | "fanvue";
      voice_kind: "preset" | "designed" | "cloned";
      voice_ownership_basis: "own_voice" | "licensed_voice" | "preset_voice";
      voice_status:
        | "draft"
        | "pending_sample"
        | "pending_consent"
        | "ready"
        | "disabled"
        | "deleted";
      workflow_kind: "image" | "video_shot";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];

/** A full row as read from a table, for example Tables<"books">. */
export type Tables<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Row"];

/** The shape for adding a row, for example TablesInsert<"books">. */
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];

/** The shape for changing a row, for example TablesUpdate<"books">. */
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];

/** One of the fixed lists, for example Enums<"job_status">. */
export type Enums<T extends keyof PublicSchema["Enums"]> =
  PublicSchema["Enums"][T];
