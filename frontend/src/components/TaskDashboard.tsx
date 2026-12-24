import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  ListTodo,
  LogOut,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Unplug,
} from "lucide-react";
import { IntegrationsPanel } from "./IntegrationsPanel";
import { McpSetupPage } from "./McpSetupPage";
import { api, getStoredTokens } from "../api/client";
import { Task, TaskPriority, TaskStatus, User } from "../types";

const MCP_BASE_URL = (import.meta.env.VITE_MCP_BASE_URL || "https://mcp-server-eta-three.vercel.app").replace(/\/$/, "");
const MCP_ENDPOINT_URL = `${MCP_BASE_URL}/mcp`;

interface TaskDashboardProps {
  user: User;
  onLogout: () => void;
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "bg-slate-100 text-slate-700",
  medium: "bg-amber-100 text-amber-800",
  high: "bg-rose-100 text-rose-800",
};

export function TaskDashboard({ user, onLogout }: TaskDashboardProps) {
  const [activeTab, setActiveTab] = useState<"tasks" | "mcp" | "integrations">("tasks");
  const [showMcpModal, setShowMcpModal] = useState<boolean>(() => !localStorage.getItem("tf_mcp_prompt_seen"));

  const dismissMcpModal = (goToMcpTab = false) => {
    localStorage.setItem("tf_mcp_prompt_seen", "1");
    setShowMcpModal(false);
    if (goToMcpTab) setActiveTab("mcp");
  };
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<TaskStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [mcpConnected, setMcpConnected] = useState(false);
  const [mcpUserEmail, setMcpUserEmail] = useState<string | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const fetchMcpStatus = useCallback(async () => {
    try {
      const res = await fetch(`${MCP_BASE_URL}/session`);
      if (!res.ok) return;
      const data = (await res.json()) as { connected: boolean; user?: { email?: string } | null };
      setMcpConnected(data.connected);
      setMcpUserEmail(data.user?.email ?? null);
    } catch {
      setMcpConnected(false);
      setMcpUserEmail(null);
    }
  }, []);

  useEffect(() => {
    fetchMcpStatus();
  }, [fetchMcpStatus]);

  const handleConnectMcp = async () => {
    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken || !refreshToken) return;
    setMcpLoading(true);
    try {
      const res = await fetch(`${MCP_BASE_URL}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: "bearer",
          user,
        }),
      });
      if (res.ok) {
        await fetchMcpStatus();
      }
    } finally {
      setMcpLoading(false);
    }
  };

  const handleLogoutMcp = async () => {
    setMcpLoading(true);
    try {
      await fetch(`${MCP_BASE_URL}/session`, { method: "DELETE" });
      await fetchMcpStatus();
    } finally {
      setMcpLoading(false);
    }
  };

  const handleCopyMcpUrl = () => {
    navigator.clipboard.writeText(MCP_ENDPOINT_URL);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listTasks(filter === "all" ? undefined : filter);
      setTasks(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load tasks";
      setError(msg);
      if (msg.toLowerCase().includes("session expired")) {
        onLogout();
      }
    } finally {
      setLoading(false);
    }
  }, [filter, onLogout]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createTask({
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        due_date: dueDate || undefined,
      });
      setTasks((prev) => [created, ...prev]);
      setTitle("");
      setDescription("");
      setPriority("medium");
      setDueDate("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (task: Task, nextStatus: TaskStatus) => {
    try {
      const updated = await api.updateTaskStatus(task.id, nextStatus);
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update task");
    }
  };

  const handleDelete = async (taskId: number) => {
    try {
      await api.deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task");
    }
  };

  const handleLogout = async () => {
    await api.logout();
    onLogout();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">TaskFlow</h1>
            <p className="text-xs text-slate-500">
              Signed in as <span className="font-medium text-slate-700">{user.full_name || user.email}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 p-1 rounded-lg mr-1">
              <button
                type="button"
                onClick={() => setActiveTab("tasks")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === "tasks"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ListTodo className="w-3.5 h-3.5" />
                Tasks
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("mcp")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === "mcp"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Bot className="w-3.5 h-3.5" />
                AI Agents & MCP
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("integrations")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  activeTab === "integrations"
                    ? "bg-white text-indigo-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Plug className="w-3.5 h-3.5" />
                Integrations
              </button>
            </div>
            <button
              type="button"
              onClick={fetchTasks}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              title="Refresh tasks"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        {showMcpModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
              <div className="flex items-center gap-2 text-indigo-600">
                <Bot className="w-5 h-5" />
                <h2 className="text-base font-bold text-slate-900">Connect Your AI Agent (MCP)</h2>
              </div>
              <p className="text-sm text-slate-600">
                Choose how you want your AI agents (OpenCode, Cursor, Antigravity) to authenticate with TaskFlow:
              </p>
              <div className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <p className="font-semibold text-slate-800">Option 1: Auto OAuth 2.1 (Access + Refresh Token)</p>
                  <p className="text-slate-600 mt-0.5">AI client opens login automatically and refreshes tokens every 15 mins.</p>
                </div>
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/60">
                  <p className="font-semibold text-indigo-900">Option 2: Manual Long-Lived Token (tf_...)</p>
                  <p className="text-indigo-800 mt-0.5">Generate a permanent token that never expires until revoked.</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => dismissMcpModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Later
                </button>
                <button
                  type="button"
                  onClick={() => dismissMcpModal(true)}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  Setup MCP / Generate Token
                </button>
              </div>
            </div>
          </div>
        )}
        {activeTab === "mcp" ? (
          <McpSetupPage />
        ) : activeTab === "integrations" ? (
          <IntegrationsPanel />
        ) : (
          <>
        <section className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">MCP Server Connection</h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  mcpConnected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {mcpConnected ? `Connected (${mcpUserEmail || "active"})` : "Not connected"}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <code className="px-2 py-1 rounded bg-slate-100 text-slate-800 font-mono">
                {MCP_ENDPOINT_URL}
              </code>
              <button
                type="button"
                onClick={handleCopyMcpUrl}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 transition cursor-pointer"
                title="Copy MCP URL"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={mcpLoading}
              onClick={handleConnectMcp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium transition cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5" />
              {mcpConnected ? "Sync MCP Session" : "Login MCP"}
            </button>
            {mcpConnected && (
              <button
                type="button"
                disabled={mcpLoading}
                onClick={handleLogoutMcp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 text-xs font-medium transition cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" />
                Logout MCP
              </button>
            )}
          </div>
        </section>
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done?"
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description..."
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Task
            </button>
          </div>
        </form>

        <div className="flex items-center gap-2">
          {(["all", "todo", "in_progress", "completed"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition cursor-pointer ${
                filter === status
                  ? "bg-indigo-600 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {status.replace("_", " ")}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          {!loading && tasks.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No tasks found. Create one above or via your MCP AI assistant!
            </div>
          ) : (
            tasks.map((task) => {
              const isDone = task.status === "completed";
              return (
                <div
                  key={task.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 flex items-start justify-between gap-4 shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        handleStatusChange(task, isDone ? "todo" : "completed")
                      }
                      className="mt-0.5 text-slate-400 hover:text-indigo-600 transition cursor-pointer"
                      title={isDone ? "Mark as todo" : "Mark as completed"}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : task.status === "in_progress" ? (
                        <Clock className="w-5 h-5 text-amber-500" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>
                    <div>
                      <h3
                        className={`text-sm font-semibold ${
                          isDone ? "line-through text-slate-400" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </h3>
                      {task.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                            PRIORITY_STYLES[task.priority]
                          }`}
                        >
                          {task.priority}
                        </span>
                        {task.due_date && (
                          <span className="text-[11px] text-slate-500">
                            Due: {task.due_date}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={task.status}
                      onChange={(e) =>
                        handleStatusChange(task, e.target.value as TaskStatus)
                      }
                      className="px-2 py-1 rounded-md border border-slate-200 text-xs bg-slate-50 text-slate-700"
                    >
                      <option value="todo">Todo</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDelete(task.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      title="Delete task"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
          </>
        )}
      </main>
    </div>
  );
}
