# Chat Summary: AG-UI Client Direct Connection — Template Editor

This document summarizes the research and architectural discussion that led to `plan.md`. It provides the context an executing agent needs to understand WHY each decision was made.

---

## Problem Statement

The source project (`/Users/araj/Documents/MIRepo/learning/agui_stream_reconnection_demo`) has a template editor with two modes:
- **FE-tools mode**: Tool calls stream to frontend for live canvas updates
- **BE-only mode**: All tools execute on backend, frontend sees final result

Three fundamental problems were identified with the FE-tools implementation:

### Problem 1: Agent doesn't know about FE tools

`fe_tool_agent.py` defines `FE_AGENT_TOOLS = [analyze_template, quality_check]` — only analysis tools. The section manipulation tools (add_section, update_section, remove_section) are registered via `useCopilotAction` on the frontend, but the backend LLM has no way to call them because they're not in its tool list.

### Problem 2: FE tool results don't propagate back to the LLM

`useCopilotAction` (CopilotKit v1) is fire-and-forget. The handler executes in the browser but returns no result to the backend agent. The LLM doesn't know what the tool did, so it can't reason about the next step. This causes issues like duplicate section creation.

### Problem 3: State divergence

If both backend and frontend execute the same tool (double execution), their states can diverge. If only the frontend executes it, the backend graph state is stale for the next LLM call.

---

## Key Research Findings

### AG-UI Protocol — Frontend-first tool model

AG-UI defines tools as **frontend-defined**: tools are registered on the client, definitions are sent to the backend via `RunAgentInput.tools`, and results flow back as tool messages. Event sequence: `TOOL_CALL_START → TOOL_CALL_ARGS → TOOL_CALL_END → TOOL_CALL_RESULT`.

Source: https://docs.ag-ui.com/concepts/tools

### CopilotKit v2 hooks

- **`useFrontendTool`** (replaces `useCopilotAction`): Auto-forwards tool definitions to backend. Handler return value flows back as ToolMessage. No double execution needed.
- **`useRenderToolCall`** / **`useRenderTool`**: For visualization only (rendering UI during tool execution), not for tool execution logic.
- **`useComponent`**: For registering dynamic React components in chat. Not relevant here.

### `ag_ui_langgraph` internals

Explored the installed package source at `.venv/lib/python3.13/site-packages/ag_ui_langgraph/agent.py`:

- `langgraph_default_merge_state()` takes `input.tools` from RunAgentInput and injects them into `state["copilotkit"]["actions"]` and `state["tools"]`
- Supports interrupt/resume via `forwarded_props.command.resume` (for pausing graph execution while waiting for FE tool result)
- Has explicit handling for "CopilotKit's after_agent restores frontend tool_calls" — designed to receive FE tool results
- `filter_object_by_schema_keys()` strips state to only schema-allowed keys (this is why `forwarded_props` was needed as a workaround)

### CopilotKit Runtime elimination — the core architectural change

The source project's Next.js API routes (`frontend-next/app/api/copilotkit/*/route.ts`) use `CopilotRuntime` + `EmptyAdapter` + `LangGraphHttpAgent`. Analysis showed this middleware layer is doing almost nothing:
- `EmptyAdapter()` — a no-op
- `LangGraphHttpAgent` — just an HTTP proxy to the FastAPI backend
- Custom `agent/connect` interception — proxies reconnection requests to backend

The backend handles ALL the real work: LangGraph agent execution, event streaming, reconnection logic, PubSub management. The middleware is pure overhead.

**Decision**: Eliminate the entire CopilotKit runtime layer. Use `HttpAgent` from `@ag-ui/client` to connect the browser directly to the FastAPI backend. CopilotKit v1.50+ speaks AG-UI protocol natively, making this possible.

### Direct HttpAgent connection

CopilotKit v1.50+ supports native AG-UI protocol. `HttpAgent` from `@ag-ui/client` replaces `LangGraphHttpAgent` from `@copilotkit/runtime/langgraph`. The `<CopilotKit>` React provider accepts an `HttpAgent` instance directly — no `runtimeUrl`, no server middleware, no Next.js API routes.

Known issue: `HttpAgent` type may not be assignable to `CopilotKit`'s expected agent type (GitHub CopilotKit/CopilotKit#3205). Plan includes fallback strategies if this occurs.

---

## Architecture Decisions

### Decision 1: No CopilotKit runtime — direct HttpAgent connection

**What's eliminated**:
- `@copilotkit/runtime` package entirely
- `CopilotRuntime`, `EmptyAdapter`, `LangGraphHttpAgent`, `copilotRuntimeNextJSAppRouterEndpoint`
- All Next.js API route files
- Next.js itself

**What remains**:
- `@copilotkit/react-core` — React hooks (useCoAgent, useFrontendTool, useCopilotChat)
- `@copilotkit/react-ui` — UI components (CopilotSidebar)
- `@ag-ui/client` — HttpAgent for direct AG-UI connection to FastAPI

**Why**: The runtime was a pass-through proxy. Removing it simplifies the architecture from 3 layers (browser → Next.js middleware → FastAPI) to 2 layers (browser → FastAPI).

### Decision 2: React + Vite instead of Next.js

Next.js was only needed for server-side API routes (the CopilotKit runtime middleware). Without middleware, a pure client-side React SPA suffices. Vite provides fast HMR and zero-config React setup.

**Why**: No server-side rendering, no API routes, no SSR — Next.js is pure overhead in this architecture.

### Decision 3: Use `useFrontendTool` for section tools

User chose to keep `FE_AGENT_TOOLS = [analyze_template, quality_check]` on the backend and define section tools via `useFrontendTool` on the frontend. This is architecturally cleaner:
- No double execution
- Tool results flow back to agent
- Clear separation: analysis = backend, UI mutation = frontend

Fallback: If `useFrontendTool` doesn't work (ag_ui_langgraph doesn't inject FE tools into LLM), revert to `useCopilotAction` + `ALL_TOOLS` on both agents.

### Decision 4: Preserve all reconnection infrastructure

The 3-tier reconnection pattern is critical and must work 100%:
- **Tier 1 (Active run)**: Synthetic catch-up from checkpointer + live PubSub events
- **Tier 2 (Completed run)**: Full catch-up from checkpointer state
- **Tier 3 (No state)**: Empty RUN_STARTED + RUN_FINISHED

All reconnection logic lives in the backend (`reconnect.py`, `pubsub.py`, `agent_runner.py`). Without the Next.js middleware proxy, CopilotKit's HttpAgent must handle the connect protocol directly to the backend.

### Decision 5: Source files are reference, not copy targets

Source frontend files use CopilotKit runtime + Next.js patterns. When creating new frontend files, read the source to understand intent, then rewrite using `@ag-ui/client` HttpAgent and `useFrontendTool`. Backend files can be copied with import path rename since they have no CopilotKit runtime dependency.

---

## EventAdapter Behavior (critical for implementation)

The `EventAdapter` class in `core/event_adapter.py` controls which events reach the frontend:

```
FE-tools mode (suppress_tool_calls=False):
  - TOOL_CALL_START/ARGS/END → streamed to frontend (FE handler runs)
  - TOOL_CALL_RESULT → SUPPRESSED (prevents CopilotKit from skipping FE handler)
  - STATE_SNAPSHOT → extracted (only "template" key sent, not full graph state)

BE-only mode (suppress_tool_calls=True):
  - TOOL_CALL_START/ARGS/END → SUPPRESSED (frontend never sees tool calls)
  - TOOL_CALL_RESULT → streamed
  - STATE_SNAPSHOT → extracted (only "template" key)
```

Both modes:
- MESSAGES_SNAPSHOT → always suppressed (prevents duplicate user message)
- RUN_STARTED → emitted, optionally followed by empty STATE_SNAPSHOT reset
- Custom events → translated to ActivitySnapshotEvent, StateDeltaEvent

---

## Template Editor Tool Architecture

### Backend tools (defined in `tools.py`):

| Tool | Description | In FE_AGENT_TOOLS? | In ALL_TOOLS? |
|------|-------------|-------------------|---------------|
| `add_section` | Add section to template | No | Yes |
| `update_section` | Modify section content/styles | No | Yes |
| `remove_section` | Delete section by ID | No | Yes |
| `reorder_sections` | Reorder sections | No | Yes |
| `update_metadata` | Set subject/preview text | No | Yes |
| `finalize_html` | Rebuild HTML from sections | No | Yes |
| `analyze_template` | Design analysis sub-graph | Yes | Yes |
| `quality_check` | Quality check sub-graph | Yes | Yes |

### Frontend tools (defined via `useFrontendTool` in TemplateEditorContent.tsx):

| Tool | Description | Defined where? |
|------|-------------|---------------|
| `add_section` | Add section, update canvas | `useFrontendTool` in TemplateEditorContent.tsx |
| `update_section` | Modify section, update canvas | `useFrontendTool` in TemplateEditorContent.tsx |
| `remove_section` | Delete section, update canvas | `useFrontendTool` in TemplateEditorContent.tsx |

In FE-tools mode, the LLM sees both backend tools (analyze, quality) AND frontend tools (add, update, remove) — totaling 5 tools. Section tools execute on the frontend only.

In BE-only mode, the LLM sees all 8 backend tools. `useFrontendTool` handlers guard with `if (mode === "be-only") return`.

---

## State Management

- **Backend state**: LangGraph checkpointer (MemorySaver) per agent. `TemplateEditorState` TypedDict with `template`, `version`, `messages`, analysis results, quality results.
- **Frontend state**: `useCoAgent<EmailTemplate>` reads STATE_SNAPSHOT events. `templateRef` (useRef) prevents stale closures in rapid tool call handlers.
- **Template context injection**: Route enriches user query with current template sections (workaround for graph input schema stripping). Also passes template via `forwarded_props`.
- **Dynamic prompt**: `build_template_prompt()` in `prompts.py` injects current sections into system prompt so LLM avoids duplicates.

---

## Environment Requirements

- Python 3.13+
- Node.js 18+ (for Vite dev server)
- Redis (for reconnection persistence — falls back to in-memory without it)
- `ANTHROPIC_API_KEY` environment variable (or `USE_VERTEX_AI=true` + Google credentials)
- `VITE_BACKEND_URL` (defaults to `http://localhost:8000`)

---

## Files NOT to copy from source

- `src/stream_reconnection_demo/agent/segment/` — Segment agent (not needed)
- `src/stream_reconnection_demo/agent/stateful_segment/` — Stateful segment (not needed)
- `src/stream_reconnection_demo/agent/template/graph.py` — Template Builder agent graph (not needed, different from template_editor)
- `src/stream_reconnection_demo/agent/template/routes.py` — Template Builder routes (not needed)
- `src/stream_reconnection_demo/core/middleware.py` — Not imported by template editor
- `frontend-next/app/api/copilotkit/` — ALL route files (CopilotKit runtime — eliminated entirely)
- `frontend-next/app/segment/`, `frontend-next/app/stateful-segment/`, `frontend-next/app/template/` — Other demo pages
- `frontend-next/components/SegmentCard.tsx`, `ProgressStatus.tsx`, `ActivityIndicator.tsx`, `ReasoningPanel.tsx`, `TemplateEditor.tsx` — Not used by template editor page
- `frontend-next/next.config.ts` — Next.js config (this project uses Vite)
