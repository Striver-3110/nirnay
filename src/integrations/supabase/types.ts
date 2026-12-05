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
      daily_quiz_jobs: {
        Row: {
          attempts: number
          error_category: string | null
          lease_expires_at: string | null
          pause_reason: string | null
          quiz_date: string
          rate_limit_failures: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          error_category?: string | null
          lease_expires_at?: string | null
          pause_reason?: string | null
          quiz_date: string
          rate_limit_failures?: number
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          error_category?: string | null
          lease_expires_at?: string | null
          pause_reason?: string | null
          quiz_date?: string
          rate_limit_failures?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      daily_quizzes: {
        Row: {
          briefing: NonNullable<Json>
          generated_at: string
          model: string
          questions: NonNullable<Json>
          quiz_date: string
        }
        ComputedFields: never
        Insert: {
          briefing?: NonNullable<Json>
          generated_at?: string
          model: string
          questions: NonNullable<Json>
          quiz_date: string
        }
        Update: {
          briefing?: NonNullable<Json>
          generated_at?: string
          model?: string
          questions?: NonNullable<Json>
          quiz_date?: string
        }
        Relationships: []
      }
      user_daily_progress: {
        Row: {
          answers: NonNullable<Json>
          completed: boolean
          completed_on: string | null
          id: string
          quiz_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          completed?: boolean
          completed_on?: string | null
          id?: string
          quiz_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          completed?: boolean
          completed_on?: string | null
          id?: string
          quiz_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_daily_progress_quiz_date_fkey"
            columns: ["quiz_date"]
            isOneToOne: false
            referencedRelation: "daily_quizzes"
            referencedColumns: ["quiz_date"]
          },
        ]
      }
      user_legacy_progress: {
        Row: {
          answers: NonNullable<Json>
          completed: boolean
          completed_on: string | null
          id: string
          imported_at: string
          quiz_date: string
          score: number
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          completed?: boolean
          completed_on?: string | null
          id?: string
          imported_at?: string
          quiz_date: string
          score?: number
          total?: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          completed?: boolean
          completed_on?: string | null
          id?: string
          imported_at?: string
          quiz_date?: string
          score?: number
          total?: number
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_daily_quiz_run:
        | {
            Args: { _allow_paused_probe?: boolean; _quiz_date: string }
            Returns: boolean
          }
        | {
            Args: {
              _allow_manual_provider_retry: boolean
              _allow_paused_probe: boolean
              _quiz_date: string
            }
            Returns: boolean
          }
      complete_daily_quiz_run:
        | {
            Args: {
              _briefing: Json
              _model: string
              _questions: Json
              _quiz_date: string
            }
            Returns: undefined
          }
        | {
            Args: { _model: string; _questions: Json; _quiz_date: string }
            Returns: undefined
          }
      fail_daily_quiz_run: {
        Args: { _failure_kind: string; _quiz_date: string }
        Returns: undefined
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
