# Plan: AG-UI Client Direct Connection Demo — Template Editor

## Context

This project is extracted from `/Users/araj/Documents/MIRepo/learning/agui_stream_reconnection_demo` (the "source project"). That project has a template editor agent with CopilotKit v1.8.16 + CopilotRuntime middleware (Next.js API routes that proxy to a FastAPI backend). The middleware layer is a pass-through proxy adding no value — the real reconnection and streaming logic lives in the FastAPI backend.

**Goal**: Create a standalone project here that:
- Extracts only the template editor agent and its dependencies from the source project
- **Eliminates the CopilotKit runtime entirely** — no `@copilotkit/runtime`, no `CopilotRuntime`, no `EmptyAdapter`, no server-side middleware
- Uses `@ag-ui/client` `HttpAgent` passed directly to the `<CopilotKit>` provider for direct browser→backend connection
- Uses **React + Vite** instead of Next.js (Next.js was only needed for the server-side API routes which are now gone)
- Upgrades CopilotKit to v1.50+ for native AG-UI protocol support
- Preserves 3-tier stream reconnection (active run, completed, no state)
- Keeps FE-tools vs BE-only mode toggle
- Uses `useFrontendTool` for section manipulation tools (instead of `useCopilotAction`)

**What is NOT in this project**: `@copilotkit/runtime`, `CopilotRuntime`, `EmptyAdapter`, `LangGraphHttpAgent`, `copilotRuntimeNextJSAppRouterEndpoint`, any Next.js API routes, any server-side Node.js middleware.

**Source project location**: `/Users/araj/Documents/MIRepo/learning/agui_stream_reconnection_demo`

---

## Critical Adaptation Rule

Source files are REFERENCE implementations built on CopilotKit runtime + Next.js. **Do NOT blindly copy.** Read the source, understand the intent, then write code that conforms to the ag-ui/client direct-connection architecture.

### Backend files
Copy verbatim with one mechanical change: find-replace `stream_reconnection_demo` → `agui_client_demo` in all imports. The backend has no dependency on CopilotKit runtime — it emits AG-UI protocol events over SSE, which is exactly what this project needs.

### Frontend files
**Treat as reference only.** Every frontend file from the source uses the OLD architecture (CopilotKit runtime, Next.js, `useCopilotAction`). When adapting:

| Source pattern | Replace with |
|---|---|
| `useCopilotAction(...)` | `useFrontendTool(...)` — auto-forwards tool defs to backend, returns results as ToolMessage |
| `runtimeUrl="/api/copilotkit"` | `agent={new HttpAgent({ url: agentUrl })}` — direct browser→FastAPI, no middleware |
| `"use client"` directive | Remove entirely — no Next.js, pure React SPA |
| `import ... from "next/navigation"` | Use vanilla `window.location` / `window.history` APIs |
| `import.meta.env.NEXT_PUBLIC_*` | `import.meta.env.VITE_*` |
| Any import from `@copilotkit/runtime` | **This is a bug** — that package does not exist in this project |
| `LangGraphHttpAgent` | **This is a bug** — use `HttpAgent` from `@ag-ui/client` |
| `CopilotRuntime`, `EmptyAdapter` | **This is a bug** — these do not exist in this project |

**Validation**: After creating each frontend file, grep it for `runtime`, `next/`, `NEXT_PUBLIC`, `useCopilotAction`, `LangGraphHttpAgent`. Any match (except in comments explaining the migration) is an error.

---

## Project Structure

```
agui-client-demo/
  backend/
    src/agui_client_demo/
      __init__.py
      main.py                          # Simplified — template editor only
      core/
        __init__.py
        agent_runner.py                # Copy from source
        event_adapter.py               # Copy from source
        events.py                      # Copy from source
        llm.py                         # Copy from source
        pubsub.py                      # Copy from source
        reconnect.py                   # Copy from source
      agent/
        __init__.py
        template_editor/
          __init__.py
          be_only_agent.py             # Copy from source
          fe_tool_agent.py             # Copy from source (keep FE_AGENT_TOOLS as-is)
          prompts.py                   # Copy from source
          routes.py                    # Copy from source
          state.py                     # Copy from source
          tools.py                     # Copy from source
        template/
          __init__.py
          analysis_graph.py            # Copy from source (sub-graph dependency)
          quality_graph.py             # Copy from source (sub-graph dependency)
          state.py                     # Copy from source (type dependency)
      schemas/
        __init__.py
        template.py                    # Copy from source
    pyproject.toml
  frontend/                            # React + Vite (NOT Next.js)
    index.html                         # Vite entry HTML
    vite.config.ts                     # Vite config with React plugin
    tsconfig.json
    tsconfig.app.json
    postcss.config.js
    package.json
    src/
      main.tsx                         # React root — renders <App />
      App.tsx                          # CopilotKit provider with HttpAgent, mode toggle
      App.css                          # Global styles + tailwind
      components/
        TemplateEditorContent.tsx      # Main editor: useCoAgent, useFrontendTool, canvas
        ComponentPalette.tsx           # Copy from source
        Nav.tsx                        # Simplified — editor-only nav with mode toggle
        SectionDropZone.tsx            # Copy from source
        TemplateEditorCanvas.tsx       # Copy from source
        TemplatePreview.tsx            # Copy from source
      hooks/
        useAgentThread.ts              # Adapted from source (no Next.js router deps)
      lib/
        template-components.ts         # Copy from source
        types.ts                       # Trimmed — template types only
  .gitignore
  plan.md
  summary.md
```

**Note**: No `app/api/` directory. No server-side routes. The frontend is a pure SPA connecting directly to the FastAPI backend.

---

## Implementation Steps

### Step 1: Scaffold project

Create the full directory structure shown above. Create `.gitignore`:
```
__pycache__/
*.pyc
.venv/
node_modules/
dist/
.env
*.egg-info/
```

Run `git init`.

### Step 2: Backend — copy core infrastructure

Copy these files from source `src/stream_reconnection_demo/core/` to `backend/src/agui_client_demo/core/`:
- `agent_runner.py` — Background task runner, publishes AG-UI events to PubSub
- `event_adapter.py` — Bridges LangGraphAgent.run() output to SSE strings, handles tool call suppression
- `events.py` — EventEmitter helper, wraps ag_ui.encoder.EventEncoder with convenience methods
- `llm.py` — LLM factory (Anthropic Claude or Google Vertex AI)
- `pubsub.py` — PubSubManager protocol + RedisPubSubManager + InMemoryPubSubManager
- `reconnect.py` — 3-tier reconnection handler (active run, completed, no state)

Create empty `__init__.py` files for all packages.

**Critical**: In ALL copied files, find-replace `stream_reconnection_demo` with `agui_client_demo`. This is the only change needed.

**Do NOT copy** `middleware.py` from source core/ — it's not imported by any template editor code.

### Step 3: Backend — copy template agents

Copy from source to `backend/src/agui_client_demo/agent/`:

**template_editor/** (all 6 files + `__init__.py`):
- `be_only_agent.py` — BE-only agent using `create_react_agent` with ALL_TOOLS
- `fe_tool_agent.py` — FE agent using `create_react_agent` with FE_AGENT_TOOLS (analyze_template, quality_check only). **Keep as-is** — section tools will come from the frontend via `useFrontendTool`
- `prompts.py` — Dynamic system prompt builder, injects current template sections
- `routes.py` — Two endpoints: `/api/v1/template-editor/fe-tools` and `/api/v1/template-editor/be-only`
- `state.py` — `TemplateEditorState` TypedDict with reducers
- `tools.py` — 8 tools + HTML assembly logic

**template/** (3 files + `__init__.py`):
- `state.py` — TypeDicts imported by template_editor
- `analysis_graph.py` — Analysis sub-graph imported by template_editor/tools.py
- `quality_graph.py` — Quality check sub-graph imported by template_editor/tools.py
- Do **NOT** copy `template/graph.py` or `template/routes.py`

**schemas/** (1 file + `__init__.py`):
- `template.py` — Pydantic models

**No modification to `fe_tool_agent.py`** — it stays with `FE_AGENT_TOOLS = [analyze_template, quality_check]`. Section manipulation tools will be defined on the frontend via `useFrontendTool` and auto-forwarded to the backend via `RunAgentInput.tools`.

Find-replace `stream_reconnection_demo` → `agui_client_demo` in all copied files.

### Step 4: Backend — create simplified main.py

Based on source `main.py`. Remove all non-template-editor agents:

**Remove**: segment graph/router, stateful_segment, template builder agent/router, unused checkpointers.

**Keep**: FastAPI with CORS (`allow_origins=["*"]`), both template editor agents with checkpointers, `LangGraphAgent` wrappers with `config={"recursion_limit": 100}`, Redis/InMemory PubSub init, template_editor_router, health endpoint, uvicorn.

### Step 5: Backend — create pyproject.toml

```toml
[project]
name = "agui-client-demo"
version = "0.1.0"
description = "AG-UI client direct connection demo — template editor"
requires-python = ">=3.13"
dependencies = [
    "ag-ui-protocol>=0.1.14",
    "ag-ui-langgraph>=0.0.29",
    "langgraph>=0.4.1",
    "langchain-anthropic>=0.4.4",
    "langchain-google-genai>=2.0.0",
    "langchain-core>=0.3.59",
    "fastapi>=0.115.0",
    "uvicorn>=0.34.0",
    "pydantic>=2.11.0",
    "redis[hiredis]>=5.0.0",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["src/agui_client_demo"]
```

### Step 6: Frontend — create package.json

```json
{
  "name": "agui-client-demo-frontend",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --port 3000",
    "build": "tsc -b && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@ag-ui/client": "latest",
    "@copilotkit/react-core": "^1.54",
    "@copilotkit/react-ui": "^1.54",
    "react": "^19.1.0",
    "react-dom": "^19.1.0"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4.1.7",
    "@types/react": "^19.1.0",
    "@types/react-dom": "^19.1.0",
    "@vitejs/plugin-react": "^4.3.0",
    "tailwindcss": "^4.1.7",
    "typescript": "^5.8.0",
    "vite": "^6.3.0"
  }
}
```

**Key differences from source**:
- **No `@copilotkit/runtime`** — the runtime is gone entirely
- **No `next`** — replaced by `vite` + `@vitejs/plugin-react`
- `@ag-ui/client` added for `HttpAgent` direct connection
- CopilotKit packages upgraded to v1.54+

### Step 7: Frontend — create Vite config files

**`vite.config.ts`**:
```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

**`index.html`** (Vite entry point, goes in frontend root):
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AG-UI Client Demo</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

**`tsconfig.json`**:
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src"]
}
```

**`postcss.config.js`**:
```js
export default { plugins: { "@tailwindcss/postcss": {} } };
```

### Step 8: Frontend — create main.tsx (React entry)

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./App.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

### Step 9: Frontend — create App.tsx (CopilotKit provider with direct HttpAgent)

This is the **core architectural change**. No `runtimeUrl`. Use `HttpAgent` from `@ag-ui/client` passed directly to the `<CopilotKit>` provider.

```tsx
import { useState, useCallback, useEffect } from "react";
import { CopilotKit } from "@copilotkit/react-core";
import { CopilotSidebar } from "@copilotkit/react-ui";
import { HttpAgent } from "@ag-ui/client";
import "@copilotkit/react-ui/styles.css";
import { TemplateEditorContent } from "@/components/TemplateEditorContent";
import { Nav } from "@/components/Nav";
import { useAgentThread } from "@/hooks/useAgentThread";

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

export default function App() {
  const [mode, setMode] = useState<"fe-tools" | "be-only">("fe-tools");
  const { threadId, ready, startNewThread } = useAgentThread();

  // Create HttpAgent pointing directly to the backend — NO CopilotKit runtime
  const agentUrl = mode === "fe-tools"
    ? `${BACKEND_URL}/api/v1/template-editor/fe-tools`
    : `${BACKEND_URL}/api/v1/template-editor/be-only`;

  const agent = new HttpAgent({ url: agentUrl });

  const handleModeSwitch = useCallback((newMode: "fe-tools" | "be-only") => {
    if (newMode === mode) return;
    setMode(newMode);
    startNewThread();
  }, [mode, startNewThread]);

  // Expose mode switch for Nav component
  if (typeof window !== "undefined") {
    (window as any).__templateEditorMode = mode;
    (window as any).__templateEditorSetMode = handleModeSwitch;
  }

  if (!ready) return null;

  return (
    <CopilotKit
      key={`${threadId}-${mode}`}
      agent={agent}
      threadId={threadId}
    >
      <CopilotSidebar
        defaultOpen={true}
        instructions="You are an email template editor."
        labels={{
          title: "Template Editor",
          initial: 'Drag components or ask: **"Create a welcome email"**',
        }}
      >
        <TemplateEditorContent mode={mode} />
      </CopilotSidebar>
    </CopilotKit>
  );
}
```

**IMPORTANT**: The exact prop name for passing `HttpAgent` to `<CopilotKit>` may vary by version. Research the installed CopilotKit v1.54+ exports. Possible prop names: `agent`, `agents`, `agentAdapter`. If `<CopilotKit>` doesn't accept `HttpAgent` directly, try wrapping it or check if there's a `useAgentAdapter` hook. The intent is clear: **no runtimeUrl, no server middleware — HttpAgent connects directly from browser to FastAPI**.

### Step 10: Frontend — create TemplateEditorContent.tsx

Extracted from source `frontend-next/app/template-editor/page.tsx`. This is the inner component that lives inside `<CopilotKit>`.

Contains:
- `useCoAgent<EmailTemplate>({ name: "default" })` for state sync
- `useCopilotChat()` for loading state
- `useFrontendTool` hooks for `add_section`, `update_section`, `remove_section`
- `assembleHtmlClient()` helper (copied from source page.tsx)
- `templateRef` pattern for stale closure prevention
- Drag-and-drop handlers (`handleAddSection`, `handleRemoveSection`)
- Renders `<Nav />` + `<TemplateEditorCanvas />`

**Key change**: Replace `useCopilotAction` with `useFrontendTool`:

```tsx
// useFrontendTool for add_section
useFrontendTool("add_section", {
  description: "Add a section to the email template",
  parameters: [
    { name: "section_type", type: "string", description: "Section type (header, body, footer, cta, image, etc.)" },
    { name: "content", type: "string", description: "HTML content for the section" },
    { name: "position", type: "number", description: "Insert position (-1 for end)" },
  ],
  handler: ({ section_type, content, position }) => {
    if (mode === "be-only") return "Handled by backend";
    updateTemplate((prev) => {
      const defaults = TEMPLATE_COMPONENTS.find(c => c.type === section_type);
      const sections = [...(prev.sections ?? [])];
      const newSection: TemplateSection = {
        id: `s${sections.length + 1}`,
        type: section_type,
        content: content || defaults?.defaultContent || "",
        styles: defaults?.defaultStyles ?? {},
      };
      const pos = position >= 0 ? position : sections.length;
      sections.splice(pos, 0, newSection);
      const html = assembleHtmlClient(sections);
      return { ...prev, sections, html, version: (prev.version ?? 0) + 1 };
    });
    return `Added ${section_type} section`;
  },
});

// Similar for update_section, remove_section
```

**Fallback**: If `useFrontendTool` is not exported by the installed CopilotKit version, revert to `useCopilotAction` AND change `fe_tool_agent.py` to use `ALL_TOOLS`.

### Step 11: Frontend — copy unchanged components

Copy from source `frontend-next/` to `frontend/src/`:
- `components/ComponentPalette.tsx` — pure React, no changes needed
- `components/SectionDropZone.tsx` — pure React, no changes needed
- `components/TemplatePreview.tsx` — pure React, no changes needed
- `components/TemplateEditorCanvas.tsx` — pure React, no changes needed
- `lib/template-components.ts` — pure data, no changes needed

**Fix imports**: Source uses `@/lib/types` and `@/components/...` with Next.js path aliases. Vite uses the same `@` alias (configured in vite.config.ts), so imports should work. If any source file uses `"use client"` directive (Next.js specific), remove it.

### Step 12: Frontend — create adapted files

**`src/hooks/useAgentThread.ts`**: Adapt from source `frontend-next/hooks/useAgentThread.ts`. The source uses `window.location.search` and `window.history.replaceState` for URL params — this works in Vite SPA too (no Next.js router dependency). Copy and verify no Next.js imports exist.

**`src/lib/types.ts`**: Keep only `TemplateSection` and `EmailTemplate`.

**`src/components/Nav.tsx`**: Simplified from source. Remove cross-demo navigation tabs. Keep only "AG-UI Client Demo" title + FE-tools/BE-only mode toggle.

**`src/App.css`**: Include tailwind directives and CopilotKit styles:
```css
@import "tailwindcss";
```

### Step 13: Install & verify backend

```bash
cd backend
uv sync
# Start Redis: redis-server (or podman run --rm -p 6379:6379 docker.io/redis:7-alpine)
# Set env: export ANTHROPIC_API_KEY=sk-...
uv run python -m agui_client_demo.main
# Expected logs:
#   "Template editor FE-tools agent ready"
#   "Template editor BE-only agent ready"
#   "Redis Pub/Sub manager initialized" (or fallback warning)
# Verify: curl http://localhost:8000/health → {"status": "ok"}
```

### Step 14: Install & verify frontend

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:3000
# Should show template editor with CopilotSidebar
```

### Step 15: Verify HttpAgent direct connection

1. Open browser dev tools → Network tab
2. Send a message in the chat
3. Verify the request goes directly to `http://localhost:8000/api/v1/template-editor/fe-tools` — NOT to any `/api/copilotkit/` intermediate route
4. Verify SSE events stream back (TEXT_MESSAGE, STATE_SNAPSHOT, etc.)

### Step 16: Test reconnection (CRITICAL)

1. Send "Create a welcome email" in FE-tools mode
2. While agent is running, reload page → should catch up mid-stream (Tier 1: active run)
3. Wait for agent to finish, reload page → should restore completed state (Tier 2: completed)
4. Open new tab → should show empty state (Tier 3: no state)
5. Repeat all 3 tests in BE-only mode

**How reconnection works without the middleware proxy**: The source project had a Next.js route that intercepted `agent/connect` and proxied it to the backend. Without middleware, CopilotKit's HttpAgent must handle the connect protocol directly. The backend already handles `requestType: "connect"` in the route. Verify that CopilotKit + HttpAgent sends the correct connect request on page reload.

**If reconnection doesn't work**: The `agent/connect` protocol may need adjustment. Check if HttpAgent sends the connect request in the format the backend expects. The backend route at `routes.py` checks `metadata.requestType == "connect"` — this may need to be adapted to whatever format CopilotKit sends via HttpAgent directly.

### Step 17: Test FE-tools mode

1. Send prompt "Create a welcome email for new SaaS users"
2. Verify `useFrontendTool` handler fires → canvas updates live with each section added
3. Verify agent receives tool result and continues reasoning (no duplicate sections)

### Step 18: Test BE-only mode

1. Toggle to BE-only (creates new thread)
2. Send same prompt
3. Verify no tool call events in chat
4. Verify final STATE_SNAPSHOT → template renders in canvas

---

## Key Architecture Decisions

### No CopilotKit runtime — direct HttpAgent connection

The source project uses `CopilotRuntime` + `LangGraphHttpAgent` + `EmptyAdapter` in Next.js API routes. This entire middleware layer is removed. The `<CopilotKit>` React provider connects directly to the FastAPI backend via `HttpAgent` from `@ag-ui/client`.

**What's gone**:
- `@copilotkit/runtime` package
- `CopilotRuntime`, `EmptyAdapter`, `LangGraphHttpAgent`, `copilotRuntimeNextJSAppRouterEndpoint`
- All Next.js API route files (`app/api/copilotkit/*/route.ts`)
- Next.js itself (`next` package)

**What remains**:
- `@copilotkit/react-core` — React hooks (useCoAgent, useFrontendTool, useCopilotChat)
- `@copilotkit/react-ui` — UI components (CopilotSidebar)
- `@ag-ui/client` — HttpAgent for direct AG-UI connection

### React + Vite instead of Next.js

Next.js was only needed for server-side API routes (the CopilotKit runtime middleware). Without middleware, a pure client-side React SPA is sufficient. Vite provides fast HMR and zero-config React setup.

### `useFrontendTool` instead of `useCopilotAction`

`useCopilotAction` (v1) is fire-and-forget. `useFrontendTool` auto-forwards tool definitions to the backend and returns results as ToolMessages. See summary.md for full rationale.

### EventAdapter behavior per mode

| Mode | suppress_tool_calls | TOOL_CALL events | TOOL_CALL_RESULT | Who executes section tools? |
|------|--------------------|--------------------|------------------|-----------------------------|
| FE-tools | False | Streamed to FE | Suppressed | Frontend via useFrontendTool |
| BE-only | True | Suppressed | Streamed | Backend via graph tools node |

---

## Fallback Strategies

### If `<CopilotKit>` doesn't accept `HttpAgent` directly:
Research the exact prop name or mechanism in CopilotKit v1.54+. Possible approaches:
1. Check if the prop is `agent`, `agents`, or `agentAdapter`
2. Check if there's a `useAgent` or `useAgentAdapter` hook
3. Check the CopilotKit changelog for v1.50+ AG-UI integration docs
4. As **last resort**: add back a single minimal Next.js API route with `CopilotRuntime` + `HttpAgent`. But exhaust all other options first — the goal is no runtime.

### If `useFrontendTool` not available or doesn't work:
1. Revert to `useCopilotAction` for FE tool handlers
2. Change `fe_tool_agent.py` to use `ALL_TOOLS` instead of `FE_AGENT_TOOLS`
3. Both modes use same tool set; EventAdapter handles FE/BE split via suppress flag

### If reconnection doesn't work without the middleware proxy:
The `agent/connect` protocol may need adaptation. Options:
1. Check what format HttpAgent sends for reconnection and adapt the backend `routes.py` to accept it
2. Add custom reconnection logic in the frontend (call the backend endpoint directly on mount with `requestType: "connect"`)
3. As last resort: add a thin proxy endpoint (not CopilotRuntime, just a fetch proxy)

---

## Source File Reference

All source files are in: `/Users/araj/Documents/MIRepo/learning/agui_stream_reconnection_demo`

| Source Path | Target Path | Action |
|-------------|-------------|--------|
| `src/stream_reconnection_demo/core/agent_runner.py` | `backend/src/agui_client_demo/core/agent_runner.py` | Copy + rename imports |
| `src/stream_reconnection_demo/core/event_adapter.py` | `backend/src/agui_client_demo/core/event_adapter.py` | Copy + rename imports |
| `src/stream_reconnection_demo/core/events.py` | `backend/src/agui_client_demo/core/events.py` | Copy + rename imports |
| `src/stream_reconnection_demo/core/llm.py` | `backend/src/agui_client_demo/core/llm.py` | Copy + rename imports |
| `src/stream_reconnection_demo/core/pubsub.py` | `backend/src/agui_client_demo/core/pubsub.py` | Copy + rename imports |
| `src/stream_reconnection_demo/core/reconnect.py` | `backend/src/agui_client_demo/core/reconnect.py` | Copy + rename imports |
| `src/stream_reconnection_demo/agent/template_editor/*.py` (6 files) | `backend/src/agui_client_demo/agent/template_editor/*.py` | Copy + rename imports |
| `src/stream_reconnection_demo/agent/template/state.py` | `backend/src/agui_client_demo/agent/template/state.py` | Copy + rename imports |
| `src/stream_reconnection_demo/agent/template/analysis_graph.py` | `backend/src/agui_client_demo/agent/template/analysis_graph.py` | Copy + rename imports |
| `src/stream_reconnection_demo/agent/template/quality_graph.py` | `backend/src/agui_client_demo/agent/template/quality_graph.py` | Copy + rename imports |
| `src/stream_reconnection_demo/schemas/template.py` | `backend/src/agui_client_demo/schemas/template.py` | Copy + rename imports |
| `src/stream_reconnection_demo/main.py` | `backend/src/agui_client_demo/main.py` | Rewrite (strip non-editor agents) |
| `frontend-next/components/ComponentPalette.tsx` | `frontend/src/components/ComponentPalette.tsx` | Reference + adapt: remove `"use client"`, verify no runtime/Next.js imports |
| `frontend-next/components/SectionDropZone.tsx` | `frontend/src/components/SectionDropZone.tsx` | Reference + adapt: remove `"use client"`, verify no runtime/Next.js imports |
| `frontend-next/components/TemplatePreview.tsx` | `frontend/src/components/TemplatePreview.tsx` | Reference + adapt: remove `"use client"`, verify no runtime/Next.js imports |
| `frontend-next/components/TemplateEditorCanvas.tsx` | `frontend/src/components/TemplateEditorCanvas.tsx` | Reference + adapt: remove `"use client"`, verify no runtime/Next.js imports |
| `frontend-next/hooks/useAgentThread.ts` | `frontend/src/hooks/useAgentThread.ts` | Reference + adapt: replace any Next.js router with vanilla URL APIs |
| `frontend-next/lib/template-components.ts` | `frontend/src/lib/template-components.ts` | Copy verbatim (pure data, no framework deps) |
| `frontend-next/lib/types.ts` | `frontend/src/lib/types.ts` | Reference + trim: keep only TemplateSection, EmailTemplate |
| `frontend-next/components/Nav.tsx` | `frontend/src/components/Nav.tsx` | Reference + rewrite: editor-only nav, no cross-demo tabs |
| `frontend-next/app/template-editor/page.tsx` | `frontend/src/components/TemplateEditorContent.tsx` | Reference + rewrite: useFrontendTool, no useCopilotAction, no runtime deps |
| N/A | `frontend/src/App.tsx` | New (CopilotKit + HttpAgent provider) |
| N/A | `frontend/src/main.tsx` | New (React root) |
| N/A | `frontend/index.html` | New (Vite entry) |
| N/A | `frontend/vite.config.ts` | New (Vite + React config) |

### Files NOT to copy from source

- `frontend-next/app/api/copilotkit/` — ALL route files (CopilotKit runtime — eliminated)
- `src/stream_reconnection_demo/agent/segment/` — not needed
- `src/stream_reconnection_demo/agent/stateful_segment/` — not needed
- `src/stream_reconnection_demo/agent/template/graph.py` — Template Builder (not editor)
- `src/stream_reconnection_demo/agent/template/routes.py` — Template Builder routes
- `src/stream_reconnection_demo/core/middleware.py` — not imported by template editor
- `frontend-next/components/SegmentCard.tsx` — not used
- `frontend-next/components/ProgressStatus.tsx` — not used
- `frontend-next/components/ActivityIndicator.tsx` — not used
- `frontend-next/components/ReasoningPanel.tsx` — not used
- `frontend-next/components/TemplateEditor.tsx` — not used (different from TemplateEditorCanvas)
- `frontend-next/next.config.ts` — Next.js config (we use Vite)
