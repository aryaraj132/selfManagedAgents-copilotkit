import { useState, useCallback, useEffect, useMemo } from "react";
import { CopilotKit } from "@copilotkit/react-core";
import { CopilotSidebar } from "@copilotkit/react-ui";
import { ConnectableHttpAgent } from "@/lib/ConnectableHttpAgent";
import "@copilotkit/react-ui/styles.css";
import { TemplateEditorContent } from "@/components/TemplateEditorContent";
import { Nav } from "@/components/Nav";
import { useAgentThread } from "@/hooks/useAgentThread";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

export default function App() {
  const [mode, setMode] = useState<"fe-tools" | "be-only">(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("mode") === "be-only" ? "be-only" : "fe-tools";
  });
  const { threadId, ready, startNewThread } = useAgentThread();

  // Create HttpAgent pointing directly to the backend — NO CopilotKit runtime
  const agentUrl =
    mode === "fe-tools"
      ? `${BACKEND_URL}/api/v1/template-editor/fe-tools`
      : `${BACKEND_URL}/api/v1/template-editor/be-only`;

  const agents = useMemo(
    () => ({ "template-editor": new ConnectableHttpAgent({ url: agentUrl }) }),
    [agentUrl]
  );

  const handleModeSwitch = useCallback(
    (newMode: "fe-tools" | "be-only") => {
      if (newMode === mode) return;
      setMode(newMode);
      // Persist mode in URL before startNewThread so it preserves the param
      const params = new URLSearchParams(window.location.search);
      params.set("mode", newMode);
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
      startNewThread();
    },
    [mode, startNewThread]
  );

  // Expose mode switch for Nav component
  useEffect(() => {
    (window as any).__templateEditorMode = mode;
    (window as any).__templateEditorSetMode = handleModeSwitch;
  }, [mode, handleModeSwitch]);

  if (!ready) return null;

  return (
    <CopilotKit
      key={`${threadId}-${mode}`}
      runtimeUrl={BACKEND_URL}
      selfManagedAgents={agents}
      agent="template-editor"
      threadId={threadId}
      headers={{ requestType: "Unauthenticated" }}
    >
      <CopilotSidebar
        defaultOpen={true}
        instructions="You are an email template editor. Help the user build and improve email templates."
        labels={{
          title: "Template Editor",
          initial:
            'Drag components from the left panel to build your template, then ask me to improve it.\n\nOr try: **"Create a welcome email for new SaaS users"**',
        }}
      >
        <TemplateEditorContent mode={mode} />
      </CopilotSidebar>
    </CopilotKit>
  );
}
