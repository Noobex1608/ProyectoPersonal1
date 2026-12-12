// Generado desde la base de datos de Supabase; no editar a mano.
// Para regenerarlo: npx supabase gen types typescript --project-id utsnvfquqhjtouqobwgf > src/interfaces/database.types.ts
// Las columnas con valores fijos (prioridad, estado…) se restringen en interfaces/index.ts.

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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_actions: {
        Row: {
          action_data: Json | null
          action_type: string
          conversation_id: string | null
          created_at: string
          id: string
          message_id: string | null
          todo_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_data?: Json | null
          action_type: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          todo_id?: string | null
        }
        Update: {
          action_data?: Json | null
          action_type?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          message_id?: string | null
          todo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_actions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_actions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "ai_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_actions_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string | null
          created_at: string
          id: string
          metadata: Json | null
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          calls: number
          day: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          kind: string
          user_id: string
        }
        Update: {
          calls?: number
          day?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          color: string
          created_at: string
          icon: string | null
          id: string
          name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          user_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      exam_results: {
        Row: {
          completed_at: string | null
          correct_answers: number
          details: NonNullable<Json>
          exam_id: string
          id: string
          incorrect_answers: number
          percentage: number
          score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          correct_answers: number
          details: NonNullable<Json>
          exam_id: string
          id?: string
          incorrect_answers: number
          percentage: number
          score: number
          user_id: string
        }
        Update: {
          completed_at?: string | null
          correct_answers?: number
          details?: NonNullable<Json>
          exam_id?: string
          id?: string
          incorrect_answers?: number
          percentage?: number
          score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_results_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
        ]
      }
      exams: {
        Row: {
          created_at: string | null
          id: string
          questions: NonNullable<Json>
          source: string
          time_limit: number | null
          topic: string
          total_points: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          questions: NonNullable<Json>
          source: string
          time_limit?: number | null
          topic: string
          total_points?: number
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          questions?: NonNullable<Json>
          source?: string
          time_limit?: number | null
          topic?: string
          total_points?: number
          user_id?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          description: string | null
          id: string
          source: string
          spent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          source?: string
          spent_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          source?: string
          spent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mind_maps: {
        Row: {
          created_at: string
          id: string
          source: string
          source_key: string
          title: string
          tree: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          source: string
          source_key: string
          title: string
          tree: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          source?: string
          source_key?: string
          title?: string
          tree?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message: string | null
          scheduled_for: string
          sent: boolean
          sent_at: string | null
          todo_id: string | null
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          scheduled_for: string
          sent?: boolean
          sent_at?: string | null
          todo_id?: string | null
          type: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          scheduled_for?: string
          sent?: boolean
          sent_at?: string | null
          todo_id?: string | null
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      pdf_chunks: {
        Row: {
          chunk_index: number
          content: string
          created_at: string | null
          embedding: string | null
          id: string
          pdf_name: string
          session_id: string | null
          token_count: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          created_at?: string | null
          embedding?: string | null
          id?: string
          pdf_name: string
          session_id?: string | null
          token_count?: number | null
          user_id: string
        }
        Update: {
          chunk_index?: number
          content?: string
          created_at?: string | null
          embedding?: string | null
          id?: string
          pdf_name?: string
          session_id?: string | null
          token_count?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pdf_chunks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "study_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string | null
          id: string
          moodle_ical_url: string | null
          notification_enabled: boolean
          notification_time: string
          telegram_id: number | null
          updated_at: string
          weekly_budget: number | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          moodle_ical_url?: string | null
          notification_enabled?: boolean
          notification_time?: string
          telegram_id?: number | null
          updated_at?: string
          weekly_budget?: number | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          moodle_ical_url?: string | null
          notification_enabled?: boolean
          notification_time?: string
          telegram_id?: number | null
          updated_at?: string
          weekly_budget?: number | null
        }
        Relationships: []
      }
      study_sessions: {
        Row: {
          content: NonNullable<Json>
          created_at: string | null
          id: string
          pdf_url: string | null
          topic: string
          total_chunks: number | null
          type: string
          updated_at: string | null
          user_id: string
          uses_rag: boolean | null
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string | null
          id?: string
          pdf_url?: string | null
          topic: string
          total_chunks?: number | null
          type: string
          updated_at?: string | null
          user_id: string
          uses_rag?: boolean | null
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string | null
          id?: string
          pdf_url?: string | null
          topic?: string
          total_chunks?: number | null
          type?: string
          updated_at?: string | null
          user_id?: string
          uses_rag?: boolean | null
        }
        Relationships: []
      }
      subtasks: {
        Row: {
          completed: boolean
          created_at: string
          id: string
          position: number
          title: string
          todo_id: string | null
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          created_at?: string
          id?: string
          position?: number
          title: string
          todo_id?: string | null
        }
        Update: {
          completed?: boolean
          created_at?: string
          id?: string
          position?: number
          title?: string
          todo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subtasks_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      telegram_link_codes: {
        Row: {
          code: string
          created_at: string | null
          expires_at: string
          id: string
          used: boolean | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string | null
          expires_at: string
          id?: string
          used?: boolean | null
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string | null
          expires_at?: string
          id?: string
          used?: boolean | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_link_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      todo_tags: {
        Row: {
          tag_id: string
          todo_id: string
        }
        ComputedFields: never
        Insert: {
          tag_id: string
          todo_id: string
        }
        Update: {
          tag_id?: string
          todo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "todo_tags_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todo_reminders: {
        Row: {
          created_at: string
          id: string
          remind_at: string
          sent_at: string | null
          todo_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          remind_at: string
          sent_at?: string | null
          todo_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          remind_at?: string
          sent_at?: string | null
          todo_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "todo_reminders_todo_id_fkey"
            columns: ["todo_id"]
            isOneToOne: false
            referencedRelation: "todos"
            referencedColumns: ["id"]
          },
        ]
      }
      todos: {
        Row: {
          category_id: string | null
          completed_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          moodle_uid: string | null
          priority: string
          reminder_sent: boolean
          reminders: Json
          status: string
          title: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          moodle_uid?: string | null
          priority?: string
          reminder_sent?: boolean
          reminders?: Json
          status?: string
          title: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          category_id?: string | null
          completed_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          moodle_uid?: string | null
          priority?: string
          reminder_sent?: boolean
          reminders?: Json
          status?: string
          title?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "todos_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      exam_statistics: {
        Row: {
          average_score: number | null
          best_score: number | null
          last_exam_date: string | null
          total_correct_answers: number | null
          total_exams_taken: number | null
          total_incorrect_answers: number | null
          user_id: string | null
          worst_score: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      study_statistics: {
        Row: {
          free_sessions: number | null
          last_study_date: string | null
          pdf_sessions: number | null
          study_days: number | null
          total_sessions: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      clean_expired_telegram_codes: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      consume_ai_quota: {
        Args: {
          p_day: string
          p_kind: string
          p_limit: number
          p_user_id: string
        }
        Returns: {
          allowed: boolean
          used: number
        }[]
      }
      match_pdf_chunks: {
        Args: {
          match_count?: number
          match_pdf_name?: string
          match_threshold?: number
          match_user_id: string
          query_embedding: string
        }
        Returns: {
          chunk_index: number
          content: string
          id: string
          similarity: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
