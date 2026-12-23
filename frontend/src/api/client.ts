import { AuthResponse, Task, TaskCreateInput, TaskStatus, User } from "../types";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

const ACCESS_KEY = "tf_access_token";
const REFRESH_KEY = "tf_refresh_token";
const USER_KEY = "tf_user";

export function getStoredTokens() {
  return {
    accessToken: localStorage.getItem(ACCESS_KEY),
    refreshToken: localStorage.getItem(REFRESH_KEY),
  };
}

export function getStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function saveAuthSession(data: AuthResponse) {
  localStorage.setItem(ACCESS_KEY, data.access_token);
  localStorage.setItem(REFRESH_KEY, data.refresh_token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
}

export function clearAuthSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        clearAuthSession();
        return null;
      }
      const data = (await res.json()) as AuthResponse;
      saveAuthSession(data);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function apiFetch<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const { accessToken } = getStoredTokens();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });

  if (res.status === 401 && retry) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiFetch<T>(path, init, false);
    }
    throw new Error("Session expired. Please sign in again.");
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  register: (email: string, password: string, full_name?: string) =>
    apiFetch<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, full_name: full_name || null }),
    }),

  login: (email: string, password: string) =>
    apiFetch<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  googleLogin: (id_token: string) =>
    apiFetch<AuthResponse>("/auth/google", {
      method: "POST",
      body: JSON.stringify({ id_token }),
    }),

  logout: async () => {
    const { refreshToken } = getStoredTokens();
    if (refreshToken) {
      await fetch(`${API_URL}/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      }).catch(() => {});
    }
    clearAuthSession();
  },

  listTasks: (status?: TaskStatus) => {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    return apiFetch<Task[]>(`/tasks${query}`);
  },

  createTask: (input: TaskCreateInput) =>
    apiFetch<Task>("/tasks", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  updateTaskStatus: (taskId: number, status: TaskStatus) =>
    apiFetch<Task>(`/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  deleteTask: (taskId: number) =>
    apiFetch<void>(`/tasks/${taskId}`, {
      method: "DELETE",
    }),

  listTokens: () =>
    apiFetch<{ id: number; name: string; token_prefix: string; created_at: string }[]>("/tokens"),

  createToken: (name: string) =>
    apiFetch<{ id: number; name: string; token_prefix: string; created_at: string; token: string }>("/tokens", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  revokeToken: (tokenId: number) =>
    apiFetch<void>(`/tokens/${tokenId}`, {
      method: "DELETE",
    }),
};
