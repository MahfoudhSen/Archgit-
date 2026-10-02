/**
 * Database types for supabase-js, mirroring supabase/migrations.
 *
 * Hand-maintained in the shape `supabase gen types typescript` produces.
 * Once a Supabase project is linked, regenerate with `npm run db:types` and
 * replace this file.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

export type PlanTier = "free" | "pro";
export type MessageRole = "user" | "assistant" | "system";
export type ChangeType = "created" | "modified" | "deleted" | "renamed";

type ProfileRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  plan: PlanTier;
} & Timestamps;

type ProjectRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  github_repo_url: string | null;
  github_repo_id: number | null;
  default_branch: string | null;
  language: string | null;
  framework: string | null;
  architecture_state: Json;
  project_summary: string | null;
  last_analyzed_at: string | null;
} & Timestamps;

type ConversationRow = {
  id: string;
  project_id: string;
  user_id: string;
  title: string;
  summary: string | null;
} & Timestamps;

type MessageRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MessageRole;
  content: string;
  model: string | null;
  tokens_input: number | null;
  tokens_output: number | null;
  created_at: string;
};

type ProjectDecisionRow = {
  id: string;
  project_id: string;
  conversation_id: string | null;
  title: string;
  description: string | null;
  reason: string | null;
  created_at: string;
};

type LearningEventRow = {
  id: string;
  user_id: string;
  project_id: string | null;
  type: string;
  concept: string;
  description: string | null;
  source: string | null;
  created_at: string;
};

type CodeChangeRow = {
  id: string;
  project_id: string;
  conversation_id: string | null;
  file_path: string;
  change_type: ChangeType;
  diff: string | null;
  summary: string | null;
  created_at: string;
};

type AiUsageEventRow = {
  id: string;
  user_id: string;
  project_id: string | null;
  request_type: string;
  model: string | null;
  tokens_input: number;
  tokens_output: number;
  created_at: string;
};

/** Insert type: columns with database defaults become optional. */
type Insertable<Row, Required extends keyof Row> = Pick<Row, Required> & Partial<Omit<Row, Required>>;

type Rel = {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
};

type Table<Row, Required extends keyof Row, Relationships extends Rel[] = []> = {
  Row: Row;
  Insert: Insertable<Row, Required>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      projects: Table<ProjectRow, "user_id" | "name">;
      conversations: Table<
        ConversationRow,
        "project_id" | "user_id",
        [
          {
            foreignKeyName: "conversations_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
      messages: Table<
        MessageRow,
        "conversation_id" | "user_id" | "role" | "content",
        [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ]
      >;
      project_decisions: Table<
        ProjectDecisionRow,
        "project_id" | "title",
        [
          {
            foreignKeyName: "project_decisions_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
      learning_events: Table<
        LearningEventRow,
        "user_id" | "type" | "concept",
        [
          {
            foreignKeyName: "learning_events_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
      code_changes: Table<
        CodeChangeRow,
        "project_id" | "file_path" | "change_type",
        [
          {
            foreignKeyName: "code_changes_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
      ai_usage_events: Table<AiUsageEventRow, "user_id" | "request_type">;
    };
    Views: { [_ in never]: never };
    Functions: {
      owns_project: { Args: { p_project_id: string }; Returns: boolean };
      owns_conversation: { Args: { p_conversation_id: string }; Returns: boolean };
    };
    Enums: {
      plan_tier: PlanTier;
      message_role: MessageRole;
      change_type: ChangeType;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
