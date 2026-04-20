import { useState, useCallback, useEffect, useMemo } from "react";
import { CopilotKit } from "@copilotkit/react-core";
import { CopilotSidebar } from "@copilotkit/react-ui";
import { ConnectableHttpAgent } from "@/lib/ConnectableHttpAgent";
import "@copilotkit/react-ui/styles.css";
import { TemplateEditorContent } from "@/components/TemplateEditorContent";
import { TripPlannerContent } from "@/components/TripPlannerContent";
import { useAgentThread } from "@/hooks/useAgentThread";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

export default function App() {
  const [mode, setMode] = useState<"fe-tools" | "be-only" | "trip-planner">(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get("mode");
    if (m === "be-only") return "be-only";
    if (m === "trip-planner") return "trip-planner";
    return "fe-tools";
  });
  const { threadId, ready, startNewThread } = useAgentThread();

  const agentUrl = (() => {
    switch (mode) {
      case "be-only":
        return `${BACKEND_URL}/api/v1/template-editor/be-only`;
      case "trip-planner":
        return `${BACKEND_URL}/api/v1/trip-planner`;
      default:
        return `${BACKEND_URL}/api/v1/template-editor/fe-tools`;
    }
  })();

  const agentName = mode === "trip-planner" ? "trip-planner" : "template-editor";
  const agents = useMemo(
    () => ({ [agentName]: new ConnectableHttpAgent({ url: agentUrl }) }),
    [agentName, agentUrl]
  );

  const handleModeSwitch = useCallback(
    (newMode: "fe-tools" | "be-only" | "trip-planner") => {
      if (newMode === mode) return;
      setMode(newMode);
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
      agent={agentName}
      threadId={threadId}
      headers={{ requestType: "Unauthenticated" }}
    >
      <CopilotSidebar
        defaultOpen={true}
        instructions={
          mode === "trip-planner"
            ? "You are a trip planner. Help the user plan their trip by setting dates, budget, destination, and activities."
            : "You are an email template editor. Help the user build and improve email templates."
        }
        labels={{
          title: mode === "trip-planner" ? "Trip Planner" : "Template Editor",
          initial:
            mode === "trip-planner"
              ? 'Tell me where you want to go!\n\nTry: **"Plan a 3-day trip to Tokyo on a $2000 budget"**'
              : 'Drag components from the left panel to build your template, then ask me to improve it.\n\nOr try: **"Create a welcome email for new SaaS users"**',
        }}
      >
        {mode === "trip-planner" ? (
          <TripPlannerContent />
        ) : (
          <TemplateEditorContent mode={mode as "fe-tools" | "be-only"} />
        )}
      </CopilotSidebar>
    </CopilotKit>
  );
}
