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
  github_repo_full_name: string | null;
  ignore_patterns: string[];
  is_external: boolean;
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

type GitHubConnectionRow = {
  user_id: string;
  github_user_id: number;
  login: string;
  avatar_url: string | null;
  scopes: string[];
  access_token_encrypted: string;
} & Timestamps;

export type SnapshotStatus = "running" | "completed" | "failed";

type RepositorySnapshotRow = {
  id: string;
  project_id: string;
  user_id: string;
  repo_full_name: string;
  branch: string;
  commit_sha: string | null;
  status: SnapshotStatus;
  error: string | null;
  file_count: number;
  total_bytes: number;
  skipped_count: number;
  skipped_secret_count: number;
  truncated: boolean;
  languages: Json;
  frameworks: Json;
  dependencies: Json;
  created_at: string;
  completed_at: string | null;
};

type RepositoryFileRow = {
  snapshot_id: string;
  project_id: string;
  path: string;
  sha: string;
  size_bytes: number;
  language: string | null;
};

type ProjectNoteRow = {
  id: string;
  project_id: string;
  user_id: string;
  file_name: string;
  content: string;
  pushed_sha: string | null;
  pushed_content: string | null;
  pushed_at: string | null;
  created_at: string;
  updated_at: string;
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
      github_connections: Table<
        GitHubConnectionRow,
        "user_id" | "github_user_id" | "login" | "access_token_encrypted"
      >;
      repository_snapshots: Table<
        RepositorySnapshotRow,
        "project_id" | "user_id" | "repo_full_name" | "branch",
        [
          {
            foreignKeyName: "repository_snapshots_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
      repository_files: Table<
        RepositoryFileRow,
        "snapshot_id" | "project_id" | "path" | "sha" | "size_bytes",
        [
          {
            foreignKeyName: "repository_files_snapshot_id_fkey";
            columns: ["snapshot_id"];
            isOneToOne: false;
            referencedRelation: "repository_snapshots";
            referencedColumns: ["id"];
          },
        ]
      >;
      guest_map_requests: Table<{ id: number; visitor: string; created_at: string }, "visitor">;
      site_events: Table<
        { id: number; created_at: string; name: string; signed_in: boolean; repo: string | null; detail: string | null },
        "name"
      >;
      public_repo_maps: Table<
        { repo_full_name: string; branch: string; commit_sha: string; summary: string | null; architecture: Json; updated_at: string },
        "repo_full_name" | "branch" | "commit_sha" | "architecture"
      >;
      project_notes: Table<
        ProjectNoteRow,
        "project_id" | "user_id" | "file_name",
        [
          {
            foreignKeyName: "project_notes_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ]
      >;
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
      snapshot_status: SnapshotStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
