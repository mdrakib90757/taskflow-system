import { useState } from "react";
import { Check, Copy, Terminal, Globe, Bot, Sparkles } from "lucide-react";

const MCP_HTTP_URL = import.meta.env.VITE_MCP_URL || "https://mcp-server-eta-three.vercel.app/mcp";
const BACKEND_API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

interface AgentConfig {
  id: string;
  name: string;
  file: string;
  transport: "Streamable HTTP" | "stdio";
  description: string;
  config: string;
}

const AGENT_CONFIGS: AgentConfig[] = [
  {
    id: "opencode",
    name: "OpenCode",
    file: "opencode.json",
    transport: "Streamable HTTP",
    description: "Add this to opencode.json in your project root or ~/.config/opencode/opencode.json.",
    config: JSON.stringify(
      {
        $schema: "https://opencode.ai/config.json",
        mcp: {
          "task-manager": {
            type: "remote",
            url: MCP_HTTP_URL,
            enabled: true,
          },
        },
      },
      null,
      2
    ),
  },
  {
    id: "vscode",
    name: "VS Code / Copilot",
    file: ".vscode/mcp.json",
    transport: "Streamable HTTP",
    description: "Add this to .vscode/mcp.json in your workspace.",
    config: JSON.stringify(
      {
        servers: {
          "task-manager": {
            type: "http",
            url: MCP_HTTP_URL,
          },
        },
      },
      null,
      2
    ),
  },
  {
    id: "claude-cursor",
    name: "Claude Desktop / Cursor / Antigravity",
    file: "mcp_config.json",
    transport: "stdio",
    description: "For local stdio-based AI clients, add this to your MCP config file.",
    config: JSON.stringify(
      {
        mcpServers: {
          "task-manager": {
            command: "d:\\taskflow-system\\venv\\Scripts\\python.exe",
            args: ["d:\\taskflow-system\\mcp-server\\server.py"],
          },
        },
      },
      null,
      2
    ),
  },
];

const MCP_TOOLS = [
  { name: "create_task", desc: "Create a new task with title, description, priority, and due date" },
  { name: "list_tasks", desc: "List all tasks or filter by todo, in_progress, or completed" },
  { name: "update_task_status", desc: "Update a task's status by task_id" },
  { name: "auth_status", desc: "Check current MCP login state and user profile" },
  { name: "login_with_email", desc: "Authenticate MCP session with email and password" },
  { name: "login_with_google", desc: "Authenticate MCP session via Google OAuth" },
  { name: "logout", desc: "Revoke MCP session tokens" },
];

export function McpSetupPage() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<string>("opencode");

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const activeAgent = AGENT_CONFIGS.find((a) => a.id === selectedAgent) || AGENT_CONFIGS[0];

  return (
    <div className="space-y-6">
      {/* Server URLs */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Globe className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Server URLs</h2>
        </div>
        <p className="text-sm text-slate-600">
          Use the MCP Server URL below for remote/HTTP-capable AI agents, or use the stdio config for local desktop clients.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                MCP Server (Streamable HTTP)
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-100 text-indigo-700">
                Port 8001
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 truncate">
                {MCP_HTTP_URL}
              </code>
              <button
                type="button"
                onClick={() => copyText("mcp-url", MCP_HTTP_URL)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition cursor-pointer"
              >
                {copiedKey === "mcp-url" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "mcp-url" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Backend REST API
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-700">
                Port 8000
              </span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 truncate">
                {BACKEND_API_URL}
              </code>
              <button
                type="button"
                onClick={() => copyText("api-url", BACKEND_API_URL)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 transition cursor-pointer"
              >
                {copiedKey === "api-url" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "api-url" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* AI Agent Configurations */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Connect Different AI Agents</h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {AGENT_CONFIGS.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => setSelectedAgent(agent.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                selectedAgent === agent.id
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {agent.name}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-800 flex items-center justify-between border-b border-slate-700">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-mono text-slate-200">{activeAgent.file}</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-700 text-slate-300">
                {activeAgent.transport}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copyText(activeAgent.id, activeAgent.config)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs font-medium text-white transition cursor-pointer"
            >
              {copiedKey === activeAgent.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Config
                </>
              )}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">
            {activeAgent.config}
          </pre>
        </div>
        <p className="text-xs text-slate-500">{activeAgent.description}</p>
      </section>

      {/* Available Tools & Example Prompts */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Available MCP Tools</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MCP_TOOLS.map((tool) => (
            <div key={tool.name} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <code className="text-xs font-mono font-semibold text-indigo-700">{tool.name}</code>
              <p className="text-xs text-slate-600 mt-1">{tool.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
