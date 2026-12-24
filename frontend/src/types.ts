export type TaskStatus = "todo" | "in_progress" | "completed";
export type TaskPriority = "low" | "medium" | "high";

export interface User {
  id: number;
  email: string;
  full_name: string | null;
  auth_provider: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Task {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  user_id: number;
  created_at: string;
  updated_at: string;
}

export interface TaskCreateInput {
  title: string;
  description?: string;
  priority: TaskPriority;
  due_date?: string;
}


export type IntegrationProvider = "trello" | "asana" | "jira" | "monday" | "clickup";

export interface TaskIntegration {
  id: number;
  provider: IntegrationProvider;
  has_api_key: boolean;
  has_access_token: boolean;
  workspace_id: string | null;
  board_id: string | null;
  is_active: boolean;
}
