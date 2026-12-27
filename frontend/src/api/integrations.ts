import { getStoredTokens } from "./client";
import { IntegrationProvider, TaskIntegration } from "../types";

const API_BASE = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { accessToken } = getStoredTokens();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const integrationsApi = {
  list: () => request<TaskIntegration[]>("/integrations"),
  save: (payload: {
    provider: IntegrationProvider;
    api_key?: string;
    access_token?: string;
    workspace_id?: string;
    board_id?: string;
  }) =>
    request<TaskIntegration>("/integrations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  remove: (provider: IntegrationProvider) =>
    request<void>(`/integrations/${provider}`, { method: "DELETE" }),
  syncTask: (
    provider: IntegrationProvider,
    payload: { task_id?: number; task_ids?: number[]; title?: string; description?: string }
  ) =>
    request<{ status: string; provider: string; synced_count?: number }>(`/integrations/${provider}/sync`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  startOAuth: (provider: IntegrationProvider) =>
    request<{ url: string }>(`/integrations/${provider}/oauth/start`),
};
