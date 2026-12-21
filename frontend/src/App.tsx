import { useEffect, useState } from "react";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { getStoredTokens, getStoredUser } from "./api/client";
import { AuthPage } from "./components/AuthPage";
import { TaskDashboard } from "./components/TaskDashboard";
import { User } from "./types";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "placeholder-client-id";

export default function App() {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [mcpStatus, setMcpStatus] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthRedirect = params.get("oauth_redirect");
    const oauthState = params.get("oauth_state") || "";
    if (oauthRedirect && user) {
      const { accessToken, refreshToken } = getStoredTokens();
      if (accessToken && refreshToken) {
        const payload = JSON.stringify({ access_token: accessToken, refresh_token: refreshToken });
        const code = btoa(payload).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const sep = oauthRedirect.includes("?") ? "&" : "?";
        window.location.href = `${oauthRedirect}${sep}code=${encodeURIComponent(code)}&state=${encodeURIComponent(oauthState)}`;
        return;
      }
    }

    const callbackUrl = params.get("mcp_callback");
    if (!callbackUrl || !user) return;

    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken || !refreshToken) return;

    fetch(callbackUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: "bearer",
        user,
      }),
    })
      .then((res) => {
        if (res.ok) {
          setMcpStatus("MCP Server authenticated! You can return to your AI agent.");
          window.history.replaceState({}, "", window.location.pathname);
        }
      })
      .catch(() => {});
  }, [user]);

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      {mcpStatus && (
        <div className="bg-emerald-600 text-white text-center text-sm py-2 px-4 font-medium">
          {mcpStatus}
        </div>
      )}
      {user ? (
        <TaskDashboard user={user} onLogout={() => setUser(null)} />
      ) : (
        <AuthPage onAuthenticated={setUser} />
      )}
    </GoogleOAuthProvider>
  );
}
