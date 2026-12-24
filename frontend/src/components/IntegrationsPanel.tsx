import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, Plug, Send, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { integrationsApi } from "../api/integrations";
import { IntegrationProvider, Task, TaskIntegration } from "../types";

interface ProviderMeta {
  id: IntegrationProvider;
  name: string;
  apiKeyLabel?: string;
  tokenLabel: string;
  workspaceLabel?: string;
  boardLabel: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: "trello",
    name: "Trello",
    apiKeyLabel: "API Key",
    tokenLabel: "API Token",
    boardLabel: "List ID",
  },
  {
    id: "asana",
    name: "Asana",
    tokenLabel: "Personal Access Token",
    boardLabel: "Project GID",
  },
  {
    id: "jira",
    name: "Jira",
    workspaceLabel: "Atlassian Domain (e.g. yourteam.atlassian.net)",
    apiKeyLabel: "Atlassian Email",
    tokenLabel: "API Token",
    boardLabel: "Project Key (e.g. PROJ)",
  },
  {
    id: "monday",
    name: "Monday.com",
    tokenLabel: "API v2 Token",
    boardLabel: "Board ID",
  },
  {
    id: "clickup",
    name: "ClickUp",
    tokenLabel: "Personal API Token (pk_...)",
    boardLabel: "List ID",
  },
];

export function IntegrationsPanel() {
  const [items, setItems] = useState<TaskIntegration[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<number[]>([]);
  const [activeProvider, setActiveProvider] = useState<IntegrationProvider | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [boardId, setBoardId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    try {
      const [data, taskList] = await Promise.all([integrationsApi.list(), api.listTasks()]);
      setItems(data);
      setTasks(taskList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load integrations");
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("trello_callback") === "1" && window.location.hash.includes("token=")) {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (token) {
        integrationsApi
          .save({ provider: "trello", access_token: token })
          .then(() => {
            setMessage("Trello connected successfully!");
            window.history.replaceState({}, "", window.location.pathname);
            return load();
          })
          .catch((err) => setError(err instanceof Error ? err.message : "Failed to save Trello token"));
        return;
      }
    }
    load();
  }, []);

  const openForm = (meta: ProviderMeta) => {
    const existing = items.find((i) => i.provider === meta.id);
    setActiveProvider(meta.id);
    setApiKey("");
    setAccessToken("");
    setWorkspaceId(existing?.workspace_id || "");
    setBoardId(existing?.board_id || "");
    setMessage(null);
    setError(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProvider) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      await integrationsApi.save({
        provider: activeProvider,
        api_key: apiKey || undefined,
        access_token: accessToken || undefined,
        workspace_id: workspaceId || undefined,
        board_id: boardId || undefined,
      });
      setMessage(`${activeProvider.toUpperCase()} connected successfully.`);
      setActiveProvider(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save integration");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (provider: IntegrationProvider) => {
    setError(null);
    setMessage(null);
    try {
      await integrationsApi.remove(provider);
      setMessage(`${provider.toUpperCase()} disconnected.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect");
    }
  };

  const handleOAuthConnect = async (provider: IntegrationProvider) => {
    setError(null);
    setMessage(null);
    try {
      const { url } = await integrationsApi.startOAuth(provider);
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "OAuth is not configured on server yet");
    }
  };

  const toggleTask = (id: number) => {
    setSelectedTaskIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllTasks = () => {
    if (selectedTaskIds.length === tasks.length) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(tasks.map((t) => t.id));
    }
  };

  const handleTestSync = async (provider: IntegrationProvider) => {
    setError(null);
    setMessage(null);
    if (tasks.length > 0 && selectedTaskIds.length === 0) {
      setError("Please select at least one task below to sync.");
      return;
    }
    try {
      const res = await integrationsApi.syncTask(
        provider,
        selectedTaskIds.length > 0
          ? { task_ids: selectedTaskIds }
          : { title: "Test Task from TaskFlow", description: "Synced via TaskFlow Integrations" }
      );
      setMessage(`${res.synced_count || 1} task(s) synced to ${provider.toUpperCase()}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    }
  };

  const currentMeta = PROVIDERS.find((p) => p.id === activeProvider);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
          <Plug className="w-5 h-5 text-indigo-600" />
          External Task Tool Integrations
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Connect Trello, Asana, Jira, Monday.com, or ClickUp (all support free plans & free APIs).
        </p>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {PROVIDERS.map((meta) => {
          const connected = items.find((i) => i.provider === meta.id);
          return (
            <div key={meta.id} className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{meta.name}</span>
                  {connected ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Not connected</span>
                  )}
                </div>
                {connected?.board_id && (
                  <p className="text-xs text-slate-500 mt-1">Target: {connected.board_id}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!connected && (
                  <button
                    onClick={() => handleOAuthConnect(meta.id)}
                    className="flex-1 text-xs font-medium px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    Connect {meta.name}
                  </button>
                )}
                <button
                  onClick={() => openForm(meta)}
                  className="text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
                >
                  {connected ? "Update" : "Manual"}
                </button>
                {connected && (
                  <>
                    <button
                      onClick={() => handleTestSync(meta.id)}
                      title="Test Sync"
                      className="p-1.5 rounded-lg border border-slate-200 text-indigo-600 hover:bg-indigo-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(meta.id)}
                      title="Disconnect"
                      className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {tasks.length > 0 && (
        <div className="border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Select Tasks to Sync ({selectedTaskIds.length}/{tasks.length})
            </h3>
            <button
              type="button"
              onClick={toggleAllTasks}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              {selectedTaskIds.length === tasks.length ? "Deselect All" : "Select All"}
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
            {tasks.map((task) => (
              <label key={task.id} className="flex items-center gap-2.5 py-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedTaskIds.includes(task.id)}
                  onChange={() => toggleTask(task.id)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span className="truncate font-medium">{task.title}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {currentMeta && (
        <form onSubmit={handleSave} className="border-t border-slate-200 pt-5 space-y-4">
          <h3 className="font-medium text-slate-900">Configure {currentMeta.name}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {currentMeta.workspaceLabel && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{currentMeta.workspaceLabel}</label>
                <input
                  type="text"
                  value={workspaceId}
                  onChange={(e) => setWorkspaceId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            )}
            {currentMeta.apiKeyLabel && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{currentMeta.apiKeyLabel}</label>
                <input
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{currentMeta.tokenLabel}</label>
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{currentMeta.boardLabel}</label>
              <input
                type="text"
                value={boardId}
                onChange={(e) => setBoardId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Saving..." : "Save Connection"}
            </button>
            <button
              type="button"
              onClick={() => setActiveProvider(null)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
