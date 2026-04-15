# AG-UI Client Demo — Walkthrough

A comprehensive walkthrough of the `agui-client-demo` project: a direct browser-to-FastAPI email template editor using the AG-UI protocol, CopilotKit React hooks, and LangGraph agents — **without** the CopilotKit runtime middleware.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture & Data Flow](#2-architecture--data-flow)
   - 2.1 [High-Level Architecture](#21-high-level-architecture)
   - 2.2 [FE-Tools vs BE-Only Modes](#22-fe-tools-vs-be-only-modes)
   - 2.3 [SSE Event Flow (ManuallyEmitState)](#23-sse-event-flow-manuallyemitstate)
   - 2.4 [3-Tier Reconnection — Deep Dive](#24-3-tier-reconnection--deep-dive)
   - 2.5 [ConnectableHttpAgent — Enabling Reconnection](#25-connectablehttpagent--enabling-reconnection)
3. [Root Configuration Files](#3-root-configuration-files)
   - 3.1 [backend/pyproject.toml](#31-backendpyprojecttoml)
   - 3.2 [frontend/package.json](#32-frontendpackagejson)
   - 3.3 [frontend/vite.config.ts](#33-frontendviteconfigts)
   - 3.4 [frontend/tsconfig.json](#34-frontendtsconfigjson)
   - 3.5 [frontend/index.html](#35-frontendindexhtml)
4. [Backend Source Code](#4-backend-source-code)
   - 4.1 [Entry Point — main.py](#41-entry-point--mainpy)
   - 4.2 [Core Module](#42-core-module)
     - 4.2.1 [llm.py — LLM Factory](#421-llmpy--llm-factory)
     - 4.2.2 [events.py — EventEmitter](#422-eventspy--eventemitter)
     - 4.2.3 [event_adapter.py — LangGraph-to-SSE Bridge](#423-event_adapterpy--langgraph-to-sse-bridge)
     - 4.2.4 [pubsub.py — PubSub Managers](#424-pubsubpy--pubsub-managers)
     - 4.2.5 [agent_runner.py — Background Task Runner](#425-agent_runnerpy--background-task-runner)
     - 4.2.6 [reconnect.py — 3-Tier Reconnection Handler](#426-reconnectpy--3-tier-reconnection-handler)
   - 4.3 [Schemas Module](#43-schemas-module)
     - 4.3.1 [template.py — Pydantic Models](#431-templatepy--pydantic-models)
   - 4.4 [Template Sub-Graphs](#44-template-sub-graphs)
     - 4.4.1 [state.py — Sub-Graph State Types](#441-statepy--sub-graph-state-types)
     - 4.4.2 [analysis_graph.py — HTML Analysis (Fan-Out/Fan-In)](#442-analysis_graphpy--html-analysis-fan-outfan-in)
     - 4.4.3 [quality_graph.py — Content Quality Check (Linear Pipeline)](#443-quality_graphpy--content-quality-check-linear-pipeline)
   - 4.5 [Template Editor Agents](#45-template-editor-agents)
     - 4.5.1 [state.py — TemplateEditorState](#451-statepy--templateeditorstate)
     - 4.5.2 [tools.py — 8 Agent Tools + ManuallyEmitState](#452-toolspy--8-agent-tools--manuallyemitstate)
     - 4.5.3 [prompts.py — Dynamic System Prompts](#453-promptspy--dynamic-system-prompts)
     - 4.5.4 [fe_tool_agent.py — FE-Tools Agent](#454-fe_tool_agentpy--fe-tools-agent)
     - 4.5.5 [be_only_agent.py — BE-Only Agent](#455-be_only_agentpy--be-only-agent)
     - 4.5.6 [routes.py — FastAPI Endpoints](#456-routespy--fastapi-endpoints)
5. [Frontend Source Code](#5-frontend-source-code)
   - 5.1 [Entry Point — main.tsx](#51-entry-point--maintsx)
   - 5.2 [App.tsx — Root Component](#52-apptsx--root-component)
   - 5.3 [Hooks](#53-hooks)
     - 5.3.1 [useAgentThread.ts — Thread Management](#531-useagentthreadts--thread-management)
   - 5.4 [Components](#54-components)
     - 5.4.1 [Nav.tsx — Mode Toggle](#541-navtsx--mode-toggle)
     - 5.4.2 [TemplateEditorContent.tsx — Main Editor](#542-templateeditorcontenttsx--main-editor)
     - 5.4.3 [TemplateEditorCanvas.tsx — 3-Column Layout](#543-templateeditorcanvastsx--3-column-layout)
     - 5.4.4 [ComponentPalette.tsx — Draggable Component List](#544-componentpalettetsx--draggable-component-list)
     - 5.4.5 [SectionDropZone.tsx — Section List with Drop Targets](#545-sectiondropzonetsx--section-list-with-drop-targets)
     - 5.4.6 [TemplatePreview.tsx — Live iframe Preview](#546-templatepreviewtsx--live-iframe-preview)
   - 5.5 [Library Files](#55-library-files)
     - 5.5.1 [types.ts — TypeScript Types](#551-typests--typescript-types)
     - 5.5.2 [template-components.ts — Component Definitions](#552-template-componentsts--component-definitions)
     - 5.5.3 [ConnectableHttpAgent.ts — Reconnection-Enabled Agent](#553-connectablehttpagentts--reconnection-enabled-agent)
6. [End-to-End Request Lifecycle](#6-end-to-end-request-lifecycle)
   - 6.1 [FE-Tools Mode: "Create a welcome email"](#61-fe-tools-mode-create-a-welcome-email)
   - 6.2 [BE-Only Mode: Same Request](#62-be-only-mode-same-request)
   - 6.3 [Reconnection: Page Reload Mid-Run (Detailed)](#63-reconnection-page-reload-mid-run-detailed)
   - 6.4 [Reconnection: Page Reload After Completion](#64-reconnection-page-reload-after-completion)
7. [Architectural Issues & Solutions](#7-architectural-issues--solutions)
   - 7.1 [Redundant FE Tool Handlers](#71-redundant-fe-tool-handlers)
   - 7.2 [Mid-Stream Preview Updates (ManuallyEmitState)](#72-mid-stream-preview-updates-manuallyemitstate)
   - 7.3 [connect() Not Implemented](#73-connect-not-implemented)
   - 7.4 [STEP_FINISHED Without STEP_STARTED on Reconnect](#74-step_finished-without-step_started-on-reconnect)
   - 7.5 [Duplicate Connect Requests](#75-duplicate-connect-requests-4-requests-on-reload)
   - 7.6 [Enriched User Message Visible on Reload](#76-enriched-user-message-visible-on-reload)
8. [Library Analysis](#8-library-analysis)
   - 8.1 [ag-ui-protocol (ag_ui.core)](#81-ag-ui-protocol-ag_uicore)
   - 8.2 [ag-ui-langgraph (ag_ui_langgraph)](#82-ag-ui-langgraph-ag_ui_langgraph)
   - 8.3 [CopilotKit React (@copilotkit/react-core, react-ui)](#83-copilotkit-react-copilotkitreact-core-react-ui)
   - 8.4 [LangGraph (langgraph)](#84-langgraph-langgraph)

---

## 1. Project Overview

`agui-client-demo` is an email template editor where an AI agent (LLM) collaborates with the user to build HTML email templates. The project demonstrates:

- **Direct browser-to-FastAPI connection** using a custom `ConnectableHttpAgent` (extending `HttpAgent` from `@ag-ui/client`) — no CopilotKit runtime middleware sits between them.
- **Two operational modes**: FE-tools (tool call events streamed to frontend) and BE-only (tool calls suppressed in the stream).
- **Backend-executed tools with mid-stream state updates** via `ManuallyEmitState` — both modes run ALL tools on the backend; the difference is only in what events reach the frontend.
- **AG-UI protocol** for structured agent-to-UI communication over Server-Sent Events (SSE).
- **3-tier stream reconnection** using LangGraph checkpointers and Redis Pub/Sub, with a careful dedup algorithm to avoid orphaned step events.

The system has two halves:

| Layer | Stack | Port |
|-------|-------|------|
| Backend | Python 3.13, FastAPI, LangGraph, ag-ui-langgraph | 8000 |
| Frontend | React 19, Vite, CopilotKit React hooks, Tailwind v4 | 5173 |

**Key architectural decisions**:

1. The CopilotKit `@copilotkit/runtime` package is deliberately excluded. Instead, `CopilotKit` provider's `selfManagedAgents` prop accepts a `ConnectableHttpAgent` instance that sends requests directly to FastAPI endpoints.
2. Both FE-tools and BE-only agents use the same `ALL_TOOLS` set. The backend is the single source of truth for tool execution. `useFrontendTool` is **not used** — mid-stream `STATE_SNAPSHOT` events (via `ManuallyEmitState`) deliver incremental canvas updates directly from backend tool execution.
3. CopilotKit provides the chat sidebar UI and `useCoAgent` for state synchronization.

---

## 2. Architecture & Data Flow

### 2.1 High-Level Architecture

```
+-----------------------------------------+
|            Browser (React)              |
|                                         |
|  CopilotKit Provider                    |
|    selfManagedAgents = {                |
|      "template-editor":                 |
|        ConnectableHttpAgent  ---------> POST -----+
|    }                                    |          |
|                                         |          v
|  useCoAgent("template-editor")          |  +-------------------+
|    state <-> template                   |  |  FastAPI (8000)   |
|    STATE_SNAPSHOT -> re-render   <-- SSE |  |                   |
|                                         |  |  /api/v1/template-|
|  assembleHtmlClient() -> preview        |  |    editor/fe-tools |
|  (local drag-and-drop only)             |  |  /api/v1/template-|
|                                         |  |    editor/be-only  |
+-----------------------------------------+  |                   |
                                             |  LangGraphAgent    |
  ConnectableHttpAgent.connect()             |    -> create_react_|
    delegates to run() ->  POST              |      agent(8 tools)|
    backend detects empty query              |    -> EventAdapter  |
    -> checkpointer-based reconnect          |    -> PubSub        |
                                             |    -> Checkpointer  |
                                             +-------------------+
```

### 2.2 FE-Tools vs BE-Only Modes

Both modes execute ALL tools on the backend. The difference is purely in what SSE events reach the frontend:

| Aspect | FE-Tools Mode | BE-Only Mode |
|--------|--------------|--------------|
| Endpoint | `POST /api/v1/template-editor/fe-tools` | `POST /api/v1/template-editor/be-only` |
| `suppress_tool_calls` | `false` | `true` |
| Tool execution | Backend (same `ALL_TOOLS`) | Backend (same `ALL_TOOLS`) |
| TOOL_CALL events in SSE | Yes (START/ARGS/END) | Suppressed |
| TOOL_CALL_RESULT in SSE | Yes (passes through) | Suppressed |
| Mid-stream STATE_SNAPSHOT | Yes (via `ManuallyEmitState`) | Yes (via `ManuallyEmitState`) |
| Canvas updates | Incremental (after each tool call) | Incremental (after each tool call) |
| FE tool handlers | None (`useFrontendTool` not used) | None |

The `FE_AGENT_TOOLS` list (`[analyze_template, quality_check]`) at `tools.py:462` is **dead code** — both agents use `ALL_TOOLS`.

### 2.3 SSE Event Flow (ManuallyEmitState)

The critical mechanism for mid-stream canvas updates is `ManuallyEmitState` — a custom event type defined in `ag_ui_langgraph`:

```
Frontend (CopilotKit)          HTTP POST              Backend (FastAPI)
---------------------    ------------------    ------------------------
RunAgentInput {               ->                 routes.py: _handle_chat()
  thread_id, run_id,                               |
  messages,                                      EventAdapter.stream_events()
  state: { template },                             |
}                                                LangGraphAgent.run()
                                                   |
                                                create_react_agent loop:
                              <-  SSE              agent -> tools -> agent
RUN_STARTED                   <-  data: {...}
STEP_STARTED("agent")        <-  data: {...}
TEXT_MESSAGE_START            <-  data: {...}    "I'll add a header..."
TEXT_MESSAGE_CONTENT (x N)   <-  data: {...}
TEXT_MESSAGE_END              <-  data: {...}
TOOL_CALL_START               <-  data: {...}    add_section(header, ...)
TOOL_CALL_ARGS                <-  data: {...}    {section_type: "header"}
TOOL_CALL_END                 <-  data: {...}
STEP_FINISHED("agent")       <-  data: {...}
STEP_STARTED("tools")        <-  data: {...}    tools node executes
  |                                              add_section() runs:
  |                                                1. Mutates template state
  |                                                2. Calls _emit_template_snapshot()
  |                                                3. dispatch_custom_event(
  |                                                     "manually_emit_state",
  |                                                     {"template": template})
  |                                                4. ag_ui_langgraph intercepts,
  |                                                   yields StateSnapshotEvent
  |                                                   IMMEDIATELY (bypassing
  |                                                   normal node-exit suppression)
STATE_SNAPSHOT                <-  data: {...}    {sections: [...], html: "..."}
  |
  v
useCoAgent state = snapshot
  -> TemplateEditorCanvas re-renders
  -> SectionDropZone shows new section
  -> TemplatePreview iframe updates
TOOL_CALL_RESULT              <-  data: {...}    "Added header section 's1'"
STEP_FINISHED("tools")       <-  data: {...}
STEP_STARTED("agent")        <-  data: {...}    Next LLM call...
  ... repeat for each tool call ...
RUN_FINISHED                  <-  data: {...}
```

**Why ManuallyEmitState is necessary:** `ag_ui_langgraph` normally suppresses STATE_SNAPSHOT emission after node execution when `model_made_tool_call=True` (agent.py:302-316). Without ManuallyEmitState, the frontend would only see the final template state after the entire run completes — not incremental updates after each tool call.

**How ManuallyEmitState works internally:**

```python
# ag_ui_langgraph/types.py:17-20
class CustomEventNames:
    ManuallyEmitState = "manually_emit_state"

# ag_ui_langgraph/agent.py:937-941
# When dispatch_custom_event("manually_emit_state", data) is called,
# the agent immediately yields a StateSnapshotEvent with the data,
# bypassing the automatic suppression for tool-calling nodes.
```

### 2.4 3-Tier Reconnection — Deep Dive

When the browser connects (page load, reconnect), the backend implements a 3-tier fallback using checkpointer state and Redis Pub/Sub.

| Tier | Condition | Behavior |
|------|-----------|----------|
| 1: Active run | `pubsub.get_active_run()` returns a `run_id` | Emit synthetic catch-up from checkpointer state, then forward live Pub/Sub events with dedup |
| 2: Completed run | Checkpointer has state but no active run | Emit full catch-up from checkpointer (RUN_STARTED + MESSAGES_SNAPSHOT + STATE_SNAPSHOT + RUN_FINISHED) |
| 3: No state | Neither active run nor checkpointer state | Emit empty RUN_STARTED + RUN_FINISHED |

**Tier 1 — Active Run Reconnection (the complex case):**

This handles reconnection when the agent is still running. The challenge is: events published to Pub/Sub before we subscribed are lost, and events we do receive may be orphaned mid-stream fragments (e.g., a STEP_FINISHED without the corresponding STEP_STARTED).

The algorithm:

```python
async def reconnect_stream():
    # 1. Open Pub/Sub subscription FIRST (buffers live events immediately)
    async with pubsub.open_subscription(thread_id, active_run_id) as live_events:

        # 2. Read checkpointer state for synthetic catch-up
        checkpoint_state = await graph.aget_state(
            {"configurable": {"thread_id": thread_id}}
        )

        # 3. Emit synthetic catch-up events (RUN_STARTED, MESSAGES_SNAPSHOT, STATE_SNAPSHOT)
        async for event in config.emit_catchup(checkpoint_state.values, ...):
            yield event

        # 4. Forward live events with dedup
        past_catchup = False  # ALWAYS start False

        async for event_data in live_events:
            if not past_catchup:
                # Only allow STEP_STARTED (clean boundary) or RUN_FINISHED (terminal)
                if "STEP_STARTED" in event_data:
                    step_name = extract_step_name_from_sse(event_data)
                    if step_name in config.node_meta:
                        if config.node_meta[step_name]["index"] > catchup_node_index:
                            past_catchup = True
                elif "RUN_FINISHED" in event_data:
                    past_catchup = True

                if not past_catchup:
                    continue  # Skip orphaned mid-stream events

            yield event_data
```

**Why `past_catchup` starts as `False`:** Even when there is no checkpoint state (catchup_node_index = -1), we must wait for a clean entry point. Without this, we might forward orphaned events like STEP_FINISHED, TEXT_MESSAGE_CONTENT (without TEXT_MESSAGE_START), or TOOL_CALL_END (without TOOL_CALL_START).

**Why TEXT_MESSAGE_START is NOT a valid trigger for `past_catchup`:** TEXT_MESSAGE_START can arrive inside a STEP that was already STEP_STARTED (but that STEP_STARTED was skipped because `past_catchup` was False). If we set `past_catchup = True` on TEXT_MESSAGE_START, the subsequent STEP_FINISHED would be forwarded without a matching STEP_STARTED, causing CopilotKit's step tracker to throw: `"Cannot send 'STEP_FINISHED' for step 'agent' that was not started"`. See [Section 7.4](#74-step_finished-without-step_started-on-reconnect) for the full debugging story.

**Safety fallback:** If the live stream ends without `past_catchup` ever becoming True (the run finished between our subscription and the first STEP_STARTED), the reconnect handler reads final checkpointer state and emits a clean RUN_FINISHED:

```python
if not past_catchup:
    final_state = await graph.aget_state({"configurable": {"thread_id": thread_id}})
    if final_state and final_state.values:
        snapshot = final_state.values.get(config.state_snapshot_key)
        if snapshot is not None:
            yield emitter.emit_state_snapshot(config.serialize_snapshot(snapshot))
    yield emitter.emit_run_finished(thread_id, run_id)
```

### 2.5 ConnectableHttpAgent — Enabling Reconnection

The base `HttpAgent` from `@ag-ui/client` throws `ConnectNotImplementedError` from its `connect()` method. CopilotKit silently catches this — meaning no reconnect request is ever sent on page load/reload.

`ConnectableHttpAgent` subclasses `HttpAgent` and overrides `connect()` to delegate to `run()`. This sends the same HTTP POST to the backend. The backend detects the empty query and triggers the checkpointer-based reconnect path.

```typescript
export class ConnectableHttpAgent extends HttpAgent {
  private _connectCache?: Map<string, Observable<BaseEvent>>;

  protected connect(input: RunAgentInput): Observable<BaseEvent> {
    if (!this._connectCache) this._connectCache = new Map();
    const key = input.threadId ?? "";
    const cached = this._connectCache.get(key);
    if (cached) return cached;

    const shared$ = this.run(input).pipe(
      shareReplay({ bufferSize: 100, refCount: false }),
      finalize(() => this._connectCache.delete(key)),
    );
    this._connectCache.set(key, shared$);
    return shared$;
  }
}
```

**`shareReplay({ bufferSize: 100, refCount: false })`:** React StrictMode double-mounts components, causing `connect()` to be called twice for the same threadId. `shareReplay` with `refCount: false` ensures:
1. The first call creates the Observable and caches it.
2. The second call (StrictMode mount 2) reuses the cached Observable.
3. `refCount: false` keeps the source alive even if mount 1 unsubscribes before mount 2 subscribes.
4. `finalize` cleans up the cache entry when all subscribers are done.

---

## 3. Root Configuration Files

### 3.1 backend/pyproject.toml

```toml
[project]
name = "agui-client-demo"
version = "0.1.0"
requires-python = ">=3.13"
dependencies = [
    "ag-ui-protocol>=0.1.14",    # AG-UI event types + encoder
    "ag-ui-langgraph>=0.0.29",   # LangGraphAgent wrapper
    "langgraph>=0.4.1",          # Graph framework + create_react_agent
    "langchain-anthropic>=0.4.4", # Claude models
    "langchain-google-genai>=2.0.0", # Gemini models (Vertex AI)
    "langchain-core>=0.3.59",    # Base LLM abstractions
    "fastapi>=0.115.0",          # HTTP framework
    "uvicorn>=0.34.0",           # ASGI server
    "pydantic>=2.11.0",          # Data validation
    "redis[hiredis]>=5.0.0",     # Redis client (optional)
]
```

Uses `hatchling` as build backend. The wheel packages `src/agui_client_demo`.

### 3.2 frontend/package.json

```json
{
  "dependencies": {
    "@ag-ui/client": "latest",          // HttpAgent (base class for ConnectableHttpAgent)
    "@copilotkit/react-core": "^1.54",  // useCoAgent, useCopilotChat
    "@copilotkit/react-ui": "^1.54",    // CopilotSidebar chat component
    "react": "^19.1.0",
    "react-dom": "^19.1.0",
    "rxjs": "^7.8.0"                    // shareReplay, finalize for ConnectableHttpAgent
  }
}
```

Note: **No `@copilotkit/runtime`**. The CopilotKit runtime middleware is deliberately excluded. **No `useFrontendTool`** — all tool execution happens on the backend.

### 3.3 frontend/vite.config.ts

```ts
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

Standard Vite + React setup with `@` path alias pointing to `./src`.

### 3.4 frontend/tsconfig.json

Target ES2020 with bundler module resolution. Path alias `@/*` maps to `./src/*`. `noEmit: true` — TypeScript is used for type checking only; Vite handles compilation.

### 3.5 frontend/index.html

Standard Vite entry point loading `/src/main.tsx` as a module script.

---

## 4. Backend Source Code

### 4.1 Entry Point — main.py

`backend/src/agui_client_demo/main.py`

The FastAPI application with lifecycle management. The `lifespan` async context manager initializes all agents and the Pub/Sub system at startup:

```python
@asynccontextmanager
async def lifespan(app: FastAPI):
    te_fe_checkpointer = MemorySaver()
    te_fe_graph = build_fe_tool_agent(checkpointer=te_fe_checkpointer)
    app.state.te_fe_graph = te_fe_graph
    app.state.te_fe_agent = LangGraphAgent(
        name="template-editor-fe", graph=te_fe_graph,
        config={"recursion_limit": 100},
    )

    te_be_checkpointer = MemorySaver()
    te_be_graph = build_be_only_agent(checkpointer=te_be_checkpointer)
    app.state.te_be_graph = te_be_graph
    app.state.te_be_agent = LangGraphAgent(
        name="template-editor-be", graph=te_be_graph,
        config={"recursion_limit": 100},
    )
```

Two separate agent instances (FE and BE) with independent checkpointers. The `recursion_limit: 100` overrides the default 25 because `create_react_agent` loops agent->tools per tool call, and building a full email template requires 30-40+ steps.

**Pub/Sub initialization** tries Redis first, falls back to in-memory:

```python
    redis_url = os.environ.get("REDIS_URL", "redis://localhost:6379")
    try:
        pubsub = RedisPubSubManager(redis_url)
        await pubsub.ping()
        app.state.pubsub = pubsub
    except Exception:
        app.state.pubsub = InMemoryPubSubManager()
```

**CopilotKit compatibility endpoints** — CopilotKit's `selfManagedAgents` still needs a `runtimeUrl` for validation and sends a `POST /` with `{"method":"info"}` to discover agents:

```python
@app.post("/")
async def copilotkit_root_post():
    return {
        "version": "1.0.0",
        "agents": [{"name": "template-editor", "description": "Email template editor agent"}],
        "mode": "sse",
    }
```

**Routes**: A single router is included:

```python
app.include_router(template_editor_router)  # /api/v1/template-editor/*
```

### 4.2 Core Module

#### 4.2.1 llm.py — LLM Factory

`backend/src/agui_client_demo/core/llm.py`

Dual-provider LLM factory controlled by the `USE_VERTEX_AI` environment variable:

```python
USE_VERTEX_AI = os.getenv("USE_VERTEX_AI", "false").lower() == "true"
DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-20250514"
DEFAULT_VERTEX_MODEL = "gemini-2.5-flash"
DEFAULT_MODEL = DEFAULT_VERTEX_MODEL if USE_VERTEX_AI else DEFAULT_ANTHROPIC_MODEL

def get_llm(model: str = DEFAULT_MODEL) -> BaseChatModel:
    if USE_VERTEX_AI:
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(model=model, vertexai=True)
    from langchain_anthropic import ChatAnthropic
    return ChatAnthropic(model=model)
```

Lazy-imports the provider-specific client so only the active provider's dependencies need to be installed.

#### 4.2.2 events.py — EventEmitter

`backend/src/agui_client_demo/core/events.py`

Wraps `ag_ui.encoder.EventEncoder` with typed helper methods for every AG-UI event type. Each `emit_*` method constructs the event object and returns an SSE-encoded string (`data: {json}\n\n`):

```python
class EventEmitter:
    def __init__(self) -> None:
        self._encoder = EventEncoder()

    def emit_run_started(self, thread_id: str, run_id: str) -> str:
        return self._encoder.encode(RunStartedEvent(thread_id=thread_id, run_id=run_id))

    def emit_state_snapshot(self, snapshot: dict) -> str:
        return self._encoder.encode(StateSnapshotEvent(snapshot=snapshot))
```

Also provides utility functions:

- `get_field(body, snake, camel, default)` — Reads from a dict trying snake_case then camelCase keys. Handles CopilotKit sending camelCase vs Python snake_case.
- `extract_user_query(messages)` — Extracts the last user message text. Handles both string and list-of-parts content formats.
- `langchain_messages_to_agui(messages)` — Converts LangChain message objects to AG-UI format dicts. Maps `HumanMessage` -> `role:"user"` and `AIMessage` -> `role:"assistant"`. Filters out tool messages. Strips injected `[CONTEXT ...]` suffixes from user messages so reconnect snapshots show the original query.

#### 4.2.3 event_adapter.py — LangGraph-to-SSE Bridge

`backend/src/agui_client_demo/core/event_adapter.py`

The `EventAdapter` class bridges `LangGraphAgent.run()` output to SSE strings. It sits between the LangGraph agent and the PubSub pipeline, applying several transformations:

```python
class EventAdapter:
    async def stream_events(
        self,
        agent: LangGraphAgent,
        input_data: RunAgentInput,
        *,
        state_snapshot_key: str = "template",
        suppress_tool_calls: bool = False,
        reset_state_on_start: bool = True,
    ) -> AsyncIterator[str]:
```

**Key filtering rules:**

1. **CUSTOM event translation** — Translates `activity_snapshot` and `state_delta` custom events into proper AG-UI typed events (`ActivitySnapshotEvent`, `StateDeltaEvent`).

2. **MESSAGES_SNAPSHOT suppression** — Always suppressed during live streaming. CopilotKit already has messages from individual TEXT_MESSAGE events; catch-up emits its own snapshot via the reconnect handler.

3. **TOOL_CALL suppression (BE-only mode)** — When `suppress_tool_calls=True`, TOOL_CALL_START/ARGS/END events are dropped. The frontend never sees tool calls.

4. **TOOL_CALL_RESULT pass-through** — TOOL_CALL_RESULT events flow through to CopilotKit in both modes. The backend executes all tools and the results complete the tool call cycle in CopilotKit. No frontend tool handlers exist to intercept.

5. **STATE_SNAPSHOT extraction** — Extracts just `snapshot[state_snapshot_key]` from the full graph state. CopilotKit receives the domain object (template dict) directly, not the entire graph state with messages, analyses, etc.

6. **Reset state on start** — After RUN_STARTED, optionally emits an empty STATE_SNAPSHOT to reset the frontend state. Disabled (`reset_state_on_start=False`) for the template editor so user-created sections persist during agent runs.

The EventAdapter also supports step filtering and reasoning event conversion (for subgraph TEXT_MESSAGE -> REASONING conversion), though these features are unused in the template editor agents.

#### 4.2.4 pubsub.py — PubSub Managers

`backend/src/agui_client_demo/core/pubsub.py`

Two implementations behind a `PubSubManager` protocol:

**Redis key layout:**

```
agent:{thread_id}:{run_id}       — Pub/Sub channel (live events)
events:{thread_id}:{run_id}      — Redis List (persisted events)
active_run:{thread_id}           — String (current run_id)
run_status:{thread_id}:{run_id}  — String (running | completed | error)
```

All keys expire after `KEY_TTL = 3600` seconds (1 hour).

**`RedisPubSubManager`** — Full implementation:

- `start_run()` — Sets the active_run pointer and marks run status as "running".
- `complete_run()` — Updates status to "completed", removes active_run pointer, publishes STREAM_END sentinel.
- `publish_event()` — RPUSH to List + PUBLISH to channel. The RPUSH return value (new list length) serves as a 1-based sequence number. Events are wrapped in JSON envelopes `{"seq": N, "event": "..."}` for deduplication.
- `publish_event_pubsub_only()` — PUBLISH to channel only (no List persistence). Used by the template editor because catch-up relies on checkpointer state, not event replay.
- `catch_up_and_follow()` — Race-condition-safe algorithm: (1) subscribe to channel first (buffers events), (2) LRANGE the full List for catch-up, (3) switch to channel, deduplicating by seq.
- `open_subscription()` — Context manager that subscribes and yields an async event iterator. Events buffer from subscription moment, allowing the caller to do catch-up work before consuming.

**`InMemoryPubSubManager`** — Pure-Python fallback using `asyncio.Queue` for fan-out. Same API. Live streaming works, but reconnection after page reload depends on whether the checkpointer still has state (MemorySaver persists within the process). Used when Redis is unavailable.

#### 4.2.5 agent_runner.py — Background Task Runner

`backend/src/agui_client_demo/core/agent_runner.py`

Runs the agent pipeline as an `asyncio.Task`, publishing each AG-UI event to PubSub. Two variants:

- `start_agent_task()` — Publishes to both Pub/Sub channel and List (for event replay reconnection).
- `start_agent_task_pubsub_only()` — Publishes to Pub/Sub channel only. Used by the template editor because catch-up relies on checkpointer state, not event replay from the List.

```python
def start_agent_task_pubsub_only(
    pubsub, segment_graph, thread_id, run_id, event_stream
) -> asyncio.Task:
    task = asyncio.create_task(
        run_agent_pubsub_only(...),
        name=f"stateful-agent-{run_id}",
    )
    _running_tasks[run_id] = task
    return task
```

Both handle errors by marking the run as errored via `pubsub.error_run()`.

#### 4.2.6 reconnect.py — 3-Tier Reconnection Handler

`backend/src/agui_client_demo/core/reconnect.py`

Generic checkpointer-based reconnection, configured per-agent via `ReconnectConfig`:

```python
@dataclass
class ReconnectConfig:
    node_meta: dict[str, dict]      # {"agent": {"index": 0}, "tools": {"index": 1}}
    state_snapshot_key: str          # "template"
    emit_catchup: Callable           # Async gen yielding SSE strings
    get_completed_count: Callable    # Returns int for dedup boundary
    serialize_snapshot: Callable     # Optional serializer
```

`handle_checkpointer_connect()` implements the 3-tier pattern described in [Section 2.4](#24-3-tier-reconnection--deep-dive).

**The dedup algorithm in detail (Tier 1):**

```python
# Forward live events, skipping until a clean entry point.
# Always start False: even with no catchup state, we must
# wait for STEP_STARTED / RUN_FINISHED to avoid forwarding
# orphaned mid-stream events (e.g. STEP_FINISHED without
# a matching STEP_STARTED).
past_catchup = False

async for event_data in live_events:
    if not past_catchup:
        if "STEP_STARTED" in event_data:
            step_name = extract_step_name_from_sse(event_data)
            if step_name and step_name in config.node_meta:
                if (
                    config.node_meta[step_name]["index"]
                    > catchup_node_index
                ):
                    past_catchup = True
        elif "RUN_FINISHED" in event_data:
            past_catchup = True
        # NOTE: TEXT_MESSAGE_START is intentionally NOT a
        # trigger. It can arrive mid-STEP (after a
        # STEP_STARTED that was already skipped), causing
        # the subsequent STEP_FINISHED to reach CopilotKit
        # without a matching STEP_STARTED — which throws
        # "Cannot send 'STEP_FINISHED' for step that was
        # not started". Only STEP_STARTED (clean boundary)
        # and RUN_FINISHED (terminal) are safe triggers.

        if not past_catchup:
            continue

    yield event_data
```

The `extract_step_name_from_sse` helper parses the SSE data field to extract the step name:

```python
def extract_step_name_from_sse(event_data: str) -> str | None:
    for line in event_data.split("\n"):
        if line.startswith("data:"):
            json_str = line[5:].lstrip()
            try:
                payload = json.loads(json_str)
                return payload.get("stepName") or payload.get("step_name")
            except (ValueError, TypeError):
                pass
    return None
```

### 4.3 Schemas Module

#### 4.3.1 template.py — Pydantic Models

`backend/src/agui_client_demo/schemas/template.py`

```python
class TemplateSection(BaseModel):
    id: str
    type: str         # header, body, footer, cta, image, etc.
    content: str
    styles: dict[str, str] = {}

class EmailTemplate(BaseModel):
    html: str = ""
    css: str = ""
    subject: str = ""
    preview_text: str = ""
    sections: list[TemplateSection] = []
    version: int = 1
```

Used by the analysis subgraph's `apply_improvements` node as a structured output target (`llm.with_structured_output(EmailTemplate)`). The main editor tools work with plain dicts matching this shape.

### 4.4 Template Sub-Graphs

#### 4.4.1 state.py — Sub-Graph State Types

`backend/src/agui_client_demo/agent/template/state.py`

Defines TypedDict state schemas for both sub-graphs:

```python
class AnalysisResult(TypedDict):
    aspect: str          # "subject", "colors", "typography", "structure"
    findings: str
    suggestions: list[str]
    severity: str        # "low", "medium", "high"

class AnalysisSubgraphState(TypedDict):
    template: dict | None
    analyses: Annotated[list[AnalysisResult], add]  # Fan-in via reducer
    overall_assessment: str | None
    needs_improvement: bool

class QualityCheckState(TypedDict):
    template: dict | None
    spelling_report: str | None
    tone_report: str | None
    cta_report: str | None
    quality_summary: str | None
```

The `analyses` field uses `Annotated[list, add]` — the `add` reducer from `operator` concatenates lists from parallel fan-in nodes rather than overwriting.

#### 4.4.2 analysis_graph.py — HTML Analysis (Fan-Out/Fan-In)

`backend/src/agui_client_demo/agent/template/analysis_graph.py`

A LangGraph `StateGraph` that analyzes an email template across 4 dimensions **in parallel**:

```
START --+-- analyze_subject --+
        +-- analyze_colors ---+
        +-- analyze_typography+-- overall_analysis --?-- apply_improvements -- END
        +-- analyze_structure +                      |
                                                     +-- END (if no improvement needed)
```

Each analysis node:
1. Extracts relevant data from `state["template"]`.
2. Formats a specialized prompt (SUBJECT_ANALYSIS_PROMPT, COLOR_ANALYSIS_PROMPT, etc.).
3. Invokes the LLM with JSON-only response format.
4. Parses the JSON response via `_parse_analysis_json()` (handles markdown code blocks).
5. Returns `{"analyses": [AnalysisResult]}` — the `add` reducer concatenates all 4 results.

`overall_analysis` synthesizes the 4 results and decides if improvement is needed. The conditional edge `_route_after_overall` routes to `apply_improvements` (which uses `llm.with_structured_output(EmailTemplate)`) or END.

#### 4.4.3 quality_graph.py — Content Quality Check (Linear Pipeline)

`backend/src/agui_client_demo/agent/template/quality_graph.py`

A linear pipeline checking content quality:

```
START -> check_spelling -> check_tone -> check_cta -> aggregate_quality -> END
```

Each node invokes the LLM with a specialized prompt. `check_tone` receives `spelling_report` from the previous node for context. `aggregate_quality` synthesizes all reports into a `quality_summary` with a rating (excellent/good/needs-work/poor).

This sub-graph is invoked manually via `ainvoke()` inside the `quality_check` tool, not added as a native subgraph node. This means its internal events do NOT appear in the parent's `astream_events()` output.

### 4.5 Template Editor Agents

#### 4.5.1 state.py — TemplateEditorState

`backend/src/agui_client_demo/agent/template_editor/state.py`

```python
class TemplateEditorState(TypedDict):
    messages: Annotated[list, add_messages]
    remaining_steps: NotRequired[RemainingSteps]
    template: Annotated[dict | None, _last_template]
    version: Annotated[int, _last_int]
    error: str | None
    analyses: Annotated[list[AnalysisResult], add]
    overall_assessment: str | None
    needs_improvement: bool
    spelling_report: str | None
    tone_report: str | None
    cta_report: str | None
    quality_summary: str | None
```

Custom reducers:
- `_last_template` — Takes the most recent non-None template. Required because parallel tool calls may each update `template` in the same step.
- `_last_int` — Takes `max(existing, new)` for monotonically increasing version numbers.
- `add_messages` — LangGraph's built-in message list reducer that handles deduplication by message ID.

#### 4.5.2 tools.py — 8 Agent Tools + ManuallyEmitState

`backend/src/agui_client_demo/agent/template_editor/tools.py`

All tools use `ToolRuntime` for state access and `Command` for atomic state updates. Each tool returns a `Command(update={...})` that atomically updates graph state including a `ToolMessage` with the tool's response text.

**The `_emit_template_snapshot` function** is the core mechanism for mid-stream canvas updates:

```python
def _emit_template_snapshot(template: dict) -> None:
    """Emit STATE_SNAPSHOT mid-stream for incremental canvas updates.

    Uses ag_ui_langgraph's ManuallyEmitState custom event which bypasses
    the automatic state snapshot suppression during tool execution.
    """
    try:
        dispatch_custom_event("manually_emit_state", {"template": template})
    except Exception:
        logger.debug("dispatch_custom_event skipped (no active callback manager)")
```

Called by `add_section`, `update_section`, `remove_section`, and `reorder_sections` after mutating the template state. This causes `ag_ui_langgraph` to immediately yield a `StateSnapshotEvent` during tool execution, before the tool returns its `Command` — delivering incremental updates to the frontend.

**Section manipulation tools:**

1. **`add_section(section_type, content, position)`** — Creates a new section with defaults from `COMPONENT_DEFAULTS`, inserts at `position` (or appends if -1), reassembles HTML, emits snapshot, returns Command.

```python
@tool
def add_section(section_type: str, content: str, runtime: ToolRuntime, position: int = -1) -> Command:
    state = runtime.state
    template = dict(state.get("template") or _default_template())
    sections = list(template.get("sections", []))
    new_section = {"id": f"s{len(sections) + 1}", "type": section_type, ...}
    sections.append(new_section)
    template["sections"] = sections
    template = assemble_html(template)
    _emit_template_snapshot(template)  # Mid-stream update to frontend
    msg = ToolMessage(content=f"Added {section_type} section '{new_id}'", tool_call_id=runtime.tool_call_id)
    return Command(update={"template": template, "version": state.get("version", 0) + 1, "messages": [msg]})
```

2. **`update_section(section_id, content, styles)`** — Finds section by ID, updates content/styles (styles parsed from JSON string), reassembles HTML, emits snapshot.

3. **`remove_section(section_id)`** — Filters out section by ID, reassembles HTML, emits snapshot.

4. **`reorder_sections(section_ids)`** — Reorders sections to match the given ID list, emits snapshot.

5. **`update_metadata(subject, preview_text)`** — Updates subject line and preview text. Does NOT emit snapshot (metadata-only change).

6. **`finalize_html()`** — Rebuilds full HTML from sections without changing content.

**Sub-graph wrapper tools:**

7. **`analyze_template()`** — Builds and invokes the analysis sub-graph. Updates state with `analyses`, `overall_assessment`, `needs_improvement`.

8. **`quality_check()`** — Builds and invokes the quality sub-graph. Updates state with spelling/tone/CTA reports and `quality_summary`.

**Tool registries:**
```python
ALL_TOOLS = [add_section, update_section, remove_section, reorder_sections,
             update_metadata, finalize_html, analyze_template, quality_check]
FE_AGENT_TOOLS = [analyze_template, quality_check]  # Dead code — both agents use ALL_TOOLS
```

#### 4.5.3 prompts.py — Dynamic System Prompts

`backend/src/agui_client_demo/agent/template_editor/prompts.py`

`build_template_prompt(state, mode)` is called by `create_react_agent` on every LLM invocation. It builds a system prompt that includes:

1. Base instructions (one tool call at a time, section types, workflow).
2. Mode-specific suffix (FE-tools: "be methodical, one at a time"; BE-only: "be thorough, build complete").
3. **Dynamic section awareness** — If `state["template"]` has sections, they are listed with IDs:
   ```
   ## Current template sections (already in the template)
     - id="s1" type=header: Welcome to Our Community!
     - id="s2" type=body: Thank you for joining...
   IMPORTANT: Use update_section with these exact IDs to modify them.
   ```
4. Current metadata (subject, preview_text).

Returns `[SystemMessage(content=prompt_text)] + list(messages)`.

#### 4.5.4 fe_tool_agent.py — FE-Tools Agent

`backend/src/agui_client_demo/agent/template_editor/fe_tool_agent.py`

```python
def build_fe_tool_agent(checkpointer=None, model: str = DEFAULT_MODEL):
    llm = get_llm(model)
    return create_react_agent(
        model=llm,
        tools=ALL_TOOLS,
        state_schema=TemplateEditorState,
        prompt=lambda state: build_template_prompt(state, mode="fe-tools"),
        checkpointer=checkpointer or MemorySaver(),
    )
```

Uses `ALL_TOOLS` (all 8 tools). The LLM sees `add_section`, `update_section`, etc. as callable tools. In FE-tools mode, `EventAdapter` streams TOOL_CALL events to the frontend so the user can see which tools are being called. The backend executes all tools and emits mid-stream STATE_SNAPSHOT via ManuallyEmitState. TOOL_CALL_RESULT passes through so CopilotKit can complete the tool call cycle.

#### 4.5.5 be_only_agent.py — BE-Only Agent

`backend/src/agui_client_demo/agent/template_editor/be_only_agent.py`

Identical to FE-tools agent except `mode="be-only"` in the prompt. The difference in behavior comes from `EventAdapter`'s `suppress_tool_calls=True` setting in the route handler — TOOL_CALL events are suppressed, but mid-stream STATE_SNAPSHOT still delivers incremental updates.

#### 4.5.6 routes.py — FastAPI Endpoints

`backend/src/agui_client_demo/agent/template_editor/routes.py`

Two POST endpoints sharing a common `_handle_chat()` function.

**`POST /api/v1/template-editor/fe-tools`:**
```python
@router.post("/template-editor/fe-tools")
async def handle_fe_tools(request: Request):
    body = await request.json()
    thread_id = get_field(body, "thread_id", "threadId", str(uuid.uuid4()))
    run_id = get_field(body, "run_id", "runId", str(uuid.uuid4()))
    query = extract_user_query(body.get("messages", []))
    frontend_state = body.get("state")
    frontend_tools = body.get("tools", [])
    metadata = body.get("metadata", {})
    request_type = metadata.get("requestType", "chat")
    if request_type == "connect":
        return await handle_checkpointer_connect(...)
    return await _handle_chat(
        ..., suppress_tool_calls=False, frontend_tools=frontend_tools,
    )
```

**`_handle_chat()` — the shared handler:**

1. **Empty query** -> Treat as reconnect, delegate to `handle_checkpointer_connect()`.
2. **Duplicate query detection** — Checks if the last human message in the checkpointer matches the current query. Before comparing, strips the `[CONTEXT ...]` suffix from the stored message (since the enrichment in step 3 below adds it to stored messages but the incoming query is clean). If they match, returns a cached response with the existing template state (avoids re-running the same prompt on reload).
3. **Template context enrichment** — Reads existing template from frontend state (or checkpointer fallback) and appends section IDs to the user message so the LLM knows what sections exist:
   ```python
   enriched_query = (
       f"{query}\n\n"
       "[CONTEXT -- current template sections already in the canvas:\n"
       f"  - id=\"s1\" type=header: Welcome...\n"
       "Use update_section with these exact IDs to modify them.]"
   )
   ```
4. **`forwarded_props`** — Template is passed via `forwarded_props` to bypass `ag_ui_langgraph`'s `filter_object_by_schema_keys`, which strips state keys not in the graph's input schema.
5. **Builds `RunAgentInput`** with messages, state, tools, and forwarded_props.
6. **Creates `EventAdapter`** with `suppress_tool_calls` and `reset_state_on_start=False`.
7. **Starts background agent task** via `start_agent_task_pubsub_only()`.
8. **Returns `StreamingResponse`** from PubSub subscription.

```python
async def live_stream():
    async with pubsub.open_subscription(thread_id, run_id) as events:
        start_agent_task_pubsub_only(pubsub, graph, thread_id, run_id, event_stream)
        async for event in events:
            yield event

return StreamingResponse(live_stream(), media_type=emitter.content_type)
```

The subscription is opened BEFORE the agent task starts, ensuring no events are missed.

**Reconnection config:**
```python
RECONNECT_CONFIG = ReconnectConfig(
    node_meta={"agent": {"index": 0}, "tools": {"index": 1}},
    state_snapshot_key="template",
    emit_catchup=_emit_synthetic_catchup,
    get_completed_count=_get_completed_count,
)
```

`_emit_synthetic_catchup` yields RUN_STARTED, MESSAGES_SNAPSHOT (from checkpointer messages converted to AG-UI format), and STATE_SNAPSHOT (template dict).

---

## 5. Frontend Source Code

### 5.1 Entry Point — main.tsx

`frontend/src/main.tsx`

```tsx
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

Standard React 19 entry. Imports `App.css` which contains `@import "tailwindcss"` for Tailwind v4.

### 5.2 App.tsx — Root Component

`frontend/src/App.tsx`

The core architectural file. Sets up the CopilotKit provider with direct backend connection via `ConnectableHttpAgent`:

```tsx
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8000";

export default function App() {
  const [mode, setMode] = useState<"fe-tools" | "be-only">(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("mode") === "be-only" ? "be-only" : "fe-tools";
  });
  const { threadId, ready, startNewThread } = useAgentThread();

  const agentUrl = mode === "fe-tools"
    ? `${BACKEND_URL}/api/v1/template-editor/fe-tools`
    : `${BACKEND_URL}/api/v1/template-editor/be-only`;

  const agents = useMemo(
    () => ({ "template-editor": new ConnectableHttpAgent({ url: agentUrl }) }),
    [agentUrl]
  );
```

**`ConnectableHttpAgent`** extends `HttpAgent` from `@ag-ui/client` to implement `connect()`. See [Section 5.5.3](#553-connectablehttpagentts--reconnection-enabled-agent) for details.

**`selfManagedAgents`** tells CopilotKit to use our agent for the `"template-editor"` agent instead of going through the runtime:

```tsx
  return (
    <CopilotKit
      key={`${threadId}-${mode}`}
      runtimeUrl={BACKEND_URL}          // For info/validation only
      selfManagedAgents={agents}         // Direct connection
      agent="template-editor"            // Active agent name
      threadId={threadId}
    >
      <CopilotSidebar defaultOpen={true} ...>
        <TemplateEditorContent mode={mode} />
      </CopilotSidebar>
    </CopilotKit>
  );
```

The `key` prop forces a full remount when `threadId` or `mode` changes, resetting all CopilotKit internal state.

**Mode persistence in URL** — `mode` is initialized from `?mode=` URL parameter (defaults to `"fe-tools"`). On switch, `handleModeSwitch` writes the new mode to the URL via `history.replaceState` before calling `startNewThread()`:

```tsx
const handleModeSwitch = useCallback((newMode: "fe-tools" | "be-only") => {
    if (newMode === mode) return;
    setMode(newMode);
    const params = new URLSearchParams(window.location.search);
    params.set("mode", newMode);
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    startNewThread();
}, [mode, startNewThread]);
```

This ensures that page reloads hit the correct backend endpoint and checkpointer. Without URL persistence, reloads always defaulted to FE-tools mode, causing the reconnect to query the wrong graph's checkpointer.

**Mode switching** creates a new thread (via `startNewThread()`) to avoid mixing FE-tools and BE-only state in the same thread.

**Window-based mode communication**: `handleModeSwitch` is exposed on `window.__templateEditorSetMode` and the current mode on `window.__templateEditorMode`. The `Nav` component reads and writes these to stay in sync without prop drilling through CopilotKit providers.

### 5.3 Hooks

#### 5.3.1 useAgentThread.ts — Thread Management

`frontend/src/hooks/useAgentThread.ts`

Manages thread IDs via URL query parameters (`?thread=uuid`):

```tsx
export function useAgentThread() {
  const [threadFromUrl, setThreadFromUrl] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("thread");
  });

  const generatedId = useRef(crypto.randomUUID());
  const threadId = threadFromUrl || generatedId.current;
```

- On first render, generates a UUID and pushes it to the URL via `history.replaceState`.
- `startNewThread()` generates a new UUID and pushes via `history.pushState`.
- `switchToThread(id)` navigates to an existing thread.
- Listens for `popstate` events (browser back/forward) to update the thread.
- When `threadId` changes, sets `ready=false` for 150ms to force CopilotKit remount.

### 5.4 Components

#### 5.4.1 Nav.tsx — Mode Toggle

`frontend/src/components/Nav.tsx`

Simple header bar with "FE Tools" and "BE Only" toggle buttons. Syncs with `App.tsx` via `window.__templateEditorMode` / `window.__templateEditorSetMode`. Active button gets `bg-blue-500 text-white shadow-sm` styling. All components include `dark:` Tailwind variants for dark mode contrast — the header uses `dark:bg-gray-900`, inactive buttons use `dark:text-gray-400 dark:hover:text-gray-200`.

#### 5.4.2 TemplateEditorContent.tsx — Main Editor

`frontend/src/components/TemplateEditorContent.tsx`

Manages template state via `useCoAgent`. **No frontend tool handlers** — all tool execution happens on the backend via ManuallyEmitState.

**State management:**
```tsx
const { state: template, setState: setTemplate } =
  useCoAgent<EmailTemplate>({ name: "template-editor" });

const currentTemplate: EmailTemplate = template ?? {
  html: "", css: "", subject: "", preview_text: "", sections: [], version: 0,
};
```

`useCoAgent` syncs state bidirectionally with the backend agent. When the backend emits STATE_SNAPSHOT events (either from ManuallyEmitState mid-stream or from reconnect catch-up), `template` updates automatically. The frontend re-renders the section list, preview, and metadata.

**Mutable ref pattern** for batched local updates:
```tsx
const templateRef = useRef<EmailTemplate>(currentTemplate);
useEffect(() => { templateRef.current = currentTemplate; }, [currentTemplate]);

const updateTemplate = useCallback(
  (updater: (prev: EmailTemplate) => EmailTemplate) => {
    const next = updater(templateRef.current);
    templateRef.current = next;
    setTemplate(next);
  },
  [setTemplate]
);
```

The ref tracks the latest template for drag-and-drop handlers. Without it, rapid local operations would each read stale React state.

**Backend-driven tool execution:**
```tsx
// Tool execution handled by backend
// Backend runs ALL_TOOLS (add_section, update_section, etc.) and emits
// STATE_SNAPSHOT mid-execution via ManuallyEmitState. CopilotKit's
// useCoAgent receives these snapshots -> state updates -> preview re-renders.
// No FE tool handlers needed — backend is the single source of truth.
```

**Drag-and-drop handlers** — `handleAddSection` and `handleRemoveSection` are local-only (no AI involvement). They use `updateTemplate` with `assembleHtmlClient()` to rebuild HTML client-side.

**`assembleHtmlClient`** — Client-side HTML assembly function that mirrors the backend's `assemble_html()`. Converts sections to table-based email HTML. Used only by the drag-and-drop handlers for immediate local feedback.

#### 5.4.3 TemplateEditorCanvas.tsx — 3-Column Layout

`frontend/src/components/TemplateEditorCanvas.tsx`

Layout component composing three panels:

```
+--------------+--------------+----------------------+
|  Component   |   Section    |     Live Preview      |
|   Palette    |   Drop Zone  |     (iframe)          |
|   (w-48)     |   (w-72)     |     (flex-1)          |
|              |              |                       |
|  Draggable   |  Ordered     |  template.subject     |
|  components  |  section     |  template.preview_text|
|              |  cards       |  template.html in     |
|              |              |  sandboxed iframe     |
+--------------+--------------+----------------------+
```

Props: `template`, `disabled`, `onAddSection`, `onRemoveSection`, `onHtmlChange`. The metadata bar shows subject (or "Untitled Template"), preview_text, and version number.

#### 5.4.4 ComponentPalette.tsx — Draggable Component List

`frontend/src/components/ComponentPalette.tsx`

Renders `TEMPLATE_COMPONENTS` as draggable items. Each item sets `e.dataTransfer.setData("component-type", comp.type)` on drag start. Disabled state (during AI work) prevents dragging.

#### 5.4.5 SectionDropZone.tsx — Section List with Drop Targets

`frontend/src/components/SectionDropZone.tsx`

Renders template sections as cards with drop targets for reordering. Each `SectionCard`:

1. Shows section type icon, label, and truncated content.
2. Has a hover-visible "x" button for removal.
3. Handles drag-over to show insertion indicators (top/bottom blue line based on cursor position relative to card midpoint).
4. On drop, calculates insertion position from cursor position.

The container itself is a drop target for appending sections at the end. When disabled (AI working), shows "AI is working..." placeholder.

#### 5.4.6 TemplatePreview.tsx — Live iframe Preview

`frontend/src/components/TemplatePreview.tsx`

Renders template HTML in a sandboxed iframe (`sandbox="allow-same-origin"`):

```tsx
useEffect(() => {
  const doc = iframe.contentDocument;
  if (userEditHtml.current !== null && userEditHtml.current === html) return;
  doc.open();
  doc.write(`<!DOCTYPE html>...<body>${html || placeholder}</body></html>`);
  doc.close();

  if (editable) {
    const emailTable = doc.querySelector('table[width="600"]...');
    if (emailTable) emailTable.setAttribute("contenteditable", "true");
    doc.addEventListener("input", () => onHtmlChangeRef.current?.(doc.body.innerHTML));
  }
}, [html, css, editable]);
```

Key detail: `userEditHtml` ref prevents rewrite loops. When the user edits in the iframe, the `input` event fires `onHtmlChange`, which updates `template.html` in React state, which triggers this effect — but the ref check skips the rewrite because the HTML matches what the user just typed.

### 5.5 Library Files

#### 5.5.1 types.ts — TypeScript Types

`frontend/src/lib/types.ts`

```typescript
export interface TemplateSection {
  id: string;
  type: string;
  content: string;
  styles?: Record<string, string>;
}

export interface EmailTemplate {
  html: string;
  css: string;
  subject: string;
  preview_text: string;
  sections: TemplateSection[];
  version: number;
}
```

Mirrors the backend's `EmailTemplate` Pydantic model. Used by `useCoAgent<EmailTemplate>` for type-safe state synchronization.

#### 5.5.2 template-components.ts — Component Definitions

`frontend/src/lib/template-components.ts`

Pure data file defining 10 component types: header, body, footer, cta, image, divider, spacer, social_links, text_block, columns. Each definition includes `type`, `label`, `icon` (single character), `defaultContent`, and `defaultStyles`.

Used by `ComponentPalette` for the drag-and-drop palette and by the `handleAddSection` drag-and-drop handler for default content.

#### 5.5.3 ConnectableHttpAgent.ts — Reconnection-Enabled Agent

`frontend/src/lib/ConnectableHttpAgent.ts`

Solves the problem that `HttpAgent.connect()` throws `ConnectNotImplementedError`, meaning CopilotKit never sends a reconnect request on page load/reload.

```typescript
export class ConnectableHttpAgent extends HttpAgent {
  private _connectCache?: Map<string, Observable<BaseEvent>>;

  protected connect(input: RunAgentInput): Observable<BaseEvent> {
    if (!this._connectCache) this._connectCache = new Map();
    const key = input.threadId ?? "";

    const cached = this._connectCache.get(key);
    if (cached) return cached;

    const shared$ = this.run(input).pipe(
      shareReplay({ bufferSize: 100, refCount: false }),
      finalize(() => this._connectCache.delete(key)),
    );

    this._connectCache.set(key, shared$);
    return shared$;
  }
}
```

**How it works:**
1. CopilotKit calls `connectAgent()` on mount -> our `connect()` runs.
2. `connect()` delegates to `this.run(input)` — same HTTP POST to the backend.
3. The backend receives the request. CopilotKit's connect input has no user messages, so `extract_user_query(messages)` returns `""`.
4. `_handle_chat()` checks `if not query.strip()` -> True -> delegates to `handle_checkpointer_connect()`.
5. The 3-tier reconnect logic runs, emitting catch-up events.
6. CopilotKit processes these events -> `useCoAgent` state restores -> UI renders the saved template.

**Cache + shareReplay:** The `_connectCache` map deduplicates concurrent `connect()` calls. `shareReplay({ bufferSize: 100, refCount: false })` ensures the Observable is shared across React StrictMode double-mounts.

---

## 6. End-to-End Request Lifecycle

### 6.1 FE-Tools Mode: "Create a welcome email"

1. **User types** "Create a welcome email for new SaaS users" in `CopilotSidebar`.

2. **CopilotKit** collects messages and state (current template from `useCoAgent`).

3. **`ConnectableHttpAgent.run()`** POSTs to `http://localhost:8000/api/v1/template-editor/fe-tools`:
   ```json
   {
     "threadId": "630263e2-...",
     "runId": "abc-123",
     "messages": [{"role": "user", "content": "Create a welcome email..."}],
     "state": {"template": null, "version": 0}
   }
   ```

4. **`handle_fe_tools()`** extracts fields. `requestType` defaults to "chat".

5. **`_handle_chat()`**:
   - Empty query check -> no, query exists.
   - Duplicate query check -> no, first message.
   - Template enrichment -> skipped (no existing template).
   - Builds `RunAgentInput`.
   - Creates `EventAdapter` with `suppress_tool_calls=False`, `reset_state_on_start=False`.
   - Opens PubSub subscription, starts background agent task.

6. **`LangGraphAgent.run()`** -> `create_react_agent` loop begins.

7. **Agent loop iteration 1** (LLM call):
   - `build_template_prompt(state, mode="fe-tools")` returns system prompt + user message.
   - LLM decides to call `update_metadata(subject="Welcome to...", preview_text="...")`.
   - Emits STEP_STARTED("agent"), TEXT_MESSAGE_START/CONTENT/END, TOOL_CALL_START/ARGS/END, STEP_FINISHED("agent").

8. **Agent loop iteration 2** (tool execution):
   - STEP_STARTED("tools").
   - `update_metadata` runs, returns `Command(update={...})`.
   - STEP_FINISHED("tools").

9. **Agent loop iteration 3** (LLM call):
   - LLM decides to call `add_section(section_type="header", content="<div>...")`.
   - TOOL_CALL events emitted.

10. **Agent loop iteration 4** (tool execution):
    - STEP_STARTED("tools").
    - `add_section` runs:
      - Mutates template: adds header section, reassembles HTML.
      - Calls `_emit_template_snapshot(template)`.
      - `dispatch_custom_event("manually_emit_state", {"template": template})`.
      - `ag_ui_langgraph` intercepts and yields `StateSnapshotEvent` **immediately**.
    - STATE_SNAPSHOT flows through EventAdapter -> PubSub -> SSE -> browser.
    - **`useCoAgent` updates**: `template` state now has 1 section -> React re-renders -> section appears in canvas, preview updates.
    - Tool returns Command -> TOOL_CALL_RESULT emitted.
    - STEP_FINISHED("tools").

11. **Agent loop iterations 5-10**: Same pattern for body, CTA, columns, divider, footer sections. Each `add_section` call emits a STATE_SNAPSHOT, and the canvas updates incrementally: 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 6 sections.

12. **Final text message**: LLM emits summary -> TEXT_MESSAGE_START/CONTENT/END events.

13. **RUN_FINISHED**: Stream ends.

### 6.2 BE-Only Mode: Same Request

Same flow with these differences:

- Endpoint: `POST /api/v1/template-editor/be-only`.
- `suppress_tool_calls=True` in `_handle_chat()`.
- `EventAdapter` drops TOOL_CALL_START/ARGS/END events -> frontend never sees tool calls.
- Backend tools still execute via `ToolRuntime` + `Command` -> state updates happen in graph state.
- `_emit_template_snapshot()` still fires -> mid-stream STATE_SNAPSHOT still reaches the frontend -> canvas still updates incrementally.
- User sees: text messages + sections appearing one by one (same incremental behavior as FE-tools mode), but without the tool call details in the chat.

### 6.3 Reconnection: Page Reload Mid-Run (Detailed)

This traces the exact sequence of events when the user reloads the page while the agent is building a template (e.g., 3 of 6 sections complete).

1. **User reloads page** during an active agent run (agent is adding section 4 of 6).

2. **Browser drops the SSE connection**. The backend's `StreamingResponse` generator will eventually fail (client disconnected), but the background `asyncio.Task` continues running, publishing events to Pub/Sub.

3. **React app re-initializes**: `App.tsx` mounts, `useAgentThread` reads `?thread=abc` from URL, `ConnectableHttpAgent` is created with the same agent URL.

4. **CopilotKit mounts and calls `connectAgent()`** -> `ConnectableHttpAgent.connect(input)`:
   - `input.threadId` = "abc" (from URL).
   - `input.messages` = [] (no user messages in connect call).
   - `connect()` delegates to `this.run(input)` -> POST to backend.

5. **Backend receives POST** at `/api/v1/template-editor/fe-tools`:
   - `extract_user_query([])` returns `""`.
   - `_handle_chat()` checks `if not query.strip()` -> True.
   - Delegates to `handle_checkpointer_connect(pubsub, graph, thread_id, run_id, RECONNECT_CONFIG)`.

6. **Tier 1 check**: `pubsub.get_active_run("abc")` -> returns the active `run_id` (background task is still running).

7. **`reconnect_stream()` executes**:
   - **Step A**: Opens Pub/Sub subscription immediately. Events from the running agent start buffering.
   - **Step B**: Reads checkpointer state: `graph.aget_state({"configurable": {"thread_id": "abc"}})`. Returns state with 3 completed sections (the checkpointer saves after each node execution).
   - **Step C**: Emits synthetic catch-up via `_emit_synthetic_catchup`:
     ```
     yield RUN_STARTED(thread_id="abc", run_id=...)
     yield MESSAGES_SNAPSHOT(messages=[{role: "user", content: "Create a welcome..."}, {role: "assistant", content: "I'll add a header..."}, ...])
     yield STATE_SNAPSHOT({sections: [s1, s2, s3], html: "...", subject: "...", ...})
     ```
   - **Step D**: Sets `past_catchup = False`.
   - **Step E**: Starts consuming buffered live events.

8. **Live event dedup**:
   - Buffered event: `STEP_FINISHED("tools")` -> skipped (`past_catchup` is False, this is STEP_FINISHED not STEP_STARTED).
   - Buffered event: `STEP_STARTED("agent")` -> `step_name="agent"` is in `node_meta`, `node_meta["agent"]["index"]=0 > catchup_node_index` -> `past_catchup = True`. Event is yielded.
   - All subsequent events flow through: TEXT_MESSAGE_*, TOOL_CALL_*, STATE_SNAPSHOT (from ManuallyEmitState for section 4), STEP_FINISHED("agent"), STEP_STARTED("tools"), etc.

9. **CopilotKit receives events**:
   - RUN_STARTED -> agent activity begins.
   - MESSAGES_SNAPSHOT -> chat history restored (user sees previous messages).
   - STATE_SNAPSHOT (from catch-up) -> `useCoAgent` state = 3-section template -> canvas renders 3 sections.
   - STEP_STARTED("agent") -> step tracker adds "agent".
   - ... subsequent live events ...
   - STATE_SNAPSHOT (from ManuallyEmitState, section 4) -> canvas updates to 4 sections.
   - ... continues until RUN_FINISHED.

10. **Result**: The user sees the template with 3 sections immediately after reload, then sections 4-6 appear incrementally as the agent continues. Chat history is preserved. Zero console errors.

### 6.4 Reconnection: Page Reload After Completion

1. **User reloads page** after the agent run has completed.

2. Same steps 3-5 as above.

3. **Tier 1 check**: `pubsub.get_active_run("abc")` -> returns `None` (run completed, `complete_run` removed the active_run pointer).

4. **Tier 2 check**: `graph.aget_state({"configurable": {"thread_id": "abc"}})` -> returns full completed state with all 6 sections.

5. **`completed_stream()` executes**:
   ```
   yield RUN_STARTED(thread_id="abc", run_id=...)
   yield MESSAGES_SNAPSHOT(messages=[...full conversation...])
   yield STATE_SNAPSHOT({sections: [s1...s6], html: "...", subject: "...", ...})
   yield RUN_FINISHED(thread_id="abc", run_id=...)
   ```

6. **CopilotKit receives events**: Full template state restored. Chat history restored. Template renders immediately with all 6 sections. No loading state (RUN_FINISHED follows immediately).

---

## 7. Architectural Issues & Solutions

This section documents the significant issues encountered during development and the fixes applied. Understanding these issues is crucial for maintaining and extending the reconnection and tool execution architecture.

### 7.1 Redundant FE Tool Handlers

**Issue:** The original design had `useFrontendTool` handlers for `add_section`, `update_section`, and `remove_section` in `TemplateEditorContent.tsx`. These handlers executed tool calls on the frontend when CopilotKit received TOOL_CALL events. However, both `fe_tool_agent.py` and `be_only_agent.py` use `ALL_TOOLS` — meaning the backend's `create_react_agent` ALSO executes these same tools via its built-in tools node. Both frontend and backend were running the same mutations.

**Why it appeared to work:** The `EventAdapter` in FE-tools mode suppressed `TOOL_CALL_RESULT` events from the backend. This prevented CopilotKit from seeing the backend's tool result, so CopilotKit used the frontend handler's return value instead. The backend's tool execution still updated the graph state (checkpointer), while the frontend handler updated the React state. Both produced identical results because `assembleHtmlClient` (frontend) and `assemble_html` (backend) produce identical HTML for the same sections.

**Fix:** Removed all `useFrontendTool` handlers from `TemplateEditorContent.tsx`. Removed `TOOL_CALL_RESULT` suppression from `EventAdapter`. Now:
- Backend is the single source of truth for tool execution.
- `_emit_template_snapshot()` (ManuallyEmitState) delivers mid-stream STATE_SNAPSHOT events during tool execution.
- CopilotKit's `useCoAgent` receives these snapshots and updates React state.
- TOOL_CALL_RESULT passes through so CopilotKit completes the tool call cycle.

**Failed approach — STATE_SNAPSHOT suppression:** Before discovering ManuallyEmitState, an attempt was made to suppress STATE_SNAPSHOT events from the EventAdapter in FE-tools mode (so that FE tool handlers alone would own state). This broke realtime canvas updates because CopilotKit's `useCoAgent` relies on STATE_SNAPSHOT for state synchronization — with it suppressed, the preview never updated during a live stream. It also broke reconnect, which emits synthetic STATE_SNAPSHOT from the checkpointer. The suppression was reverted, and ManuallyEmitState was adopted instead (see 7.2 below).

### 7.2 Mid-Stream Preview Updates (ManuallyEmitState)

**Issue:** After removing FE tool handlers, the template preview only updated at the end of the agent run, not incrementally after each tool call. The canvas would jump from 0 sections to all 6 sections at once.

**Root cause:** `ag_ui_langgraph` suppresses STATE_SNAPSHOT emission after node execution when `model_made_tool_call=True` (agent.py:302-316). The normal node-exit snapshot was being suppressed because the agent node made tool calls. The `_emit_template_snapshot()` function in `tools.py` was **commented out**.

**Fix:** Uncommented `_emit_template_snapshot()` which calls `dispatch_custom_event("manually_emit_state", {"template": template})`. This uses `ag_ui_langgraph`'s `ManuallyEmitState` mechanism to immediately yield a `StateSnapshotEvent` during tool execution, bypassing the automatic suppression. Each tool call (`add_section`, `update_section`, `remove_section`, `reorder_sections`) now emits a STATE_SNAPSHOT after mutating the template, delivering incremental canvas updates.

**Verification:** Playwright test confirmed sections appear incrementally: 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 6 over ~14 seconds, with the preview updating after each addition.

### 7.3 connect() Not Implemented

**Issue:** On page reload, the template state was not restored. The canvas was empty and chat history was lost.

**Root cause:** `HttpAgent` from `@ag-ui/client` throws `ConnectNotImplementedError` from its `connect()` method. CopilotKit silently catches this error and proceeds without reconnecting. No connect request was ever sent to the backend. The entire 3-tier reconnection system (`reconnect.py`) was never invoked.

**Fix:** Created `ConnectableHttpAgent` (see [Section 5.5.3](#553-connectablehttpagentts--reconnection-enabled-agent)) that overrides `connect()` to delegate to `run()`. The same HTTP POST hits the backend, where the empty query detection triggers the reconnect path. `shareReplay` handles React StrictMode double-mount deduplication.

### 7.4 STEP_FINISHED Without STEP_STARTED on Reconnect

**Issue:** Reloading the page mid-stream caused console errors: `"Cannot send 'STEP_FINISHED' for step 'agent' that was not started"`. Up to 20 errors appeared per reload, in both `agent_run_failed_event` and `agent_connect_failed` contexts.

**Root cause analysis:**

CopilotKit's AG-UI event validator (in the bundled `chunk-UJE25L4Z.js`) maintains a step tracking map:

```javascript
case EventType.STEP_STARTED:
  // Adds step to active map
  u.set(stepName, true);
  return of(event);

case EventType.STEP_FINISHED:
  // Removes step from active map — throws if not present
  return u.has(stepName)
    ? (u.delete(stepName), of(event))
    : throwError(() => new AGUIError(
        `Cannot send 'STEP_FINISHED' for step "${stepName}" that was not started`
      ));
```

The original reconnect dedup logic allowed `TEXT_MESSAGE_START` to trigger `past_catchup = True`:

```python
# ORIGINAL (buggy)
if "TEXT_MESSAGE_START" in event_data or "RUN_FINISHED" in event_data:
    past_catchup = True
```

**The bug scenario:**

```
Live events in Pub/Sub buffer:
  [skipped] STEP_STARTED("agent")       <- past_catchup=False, skipped
  [triggers] TEXT_MESSAGE_START          <- past_catchup becomes True, forwarded
  [forwarded] TEXT_MESSAGE_CONTENT
  [forwarded] TEXT_MESSAGE_END
  [forwarded] STEP_FINISHED("agent")    <- ERROR! "agent" was never STEP_STARTED
```

When `past_catchup` triggered on `TEXT_MESSAGE_START`, we entered the live stream mid-STEP. The `STEP_STARTED("agent")` had already been published to Pub/Sub before our subscription started (or was skipped because `past_catchup` was False). But `STEP_FINISHED("agent")` came AFTER `TEXT_MESSAGE_START` and was forwarded — without a matching `STEP_STARTED`.

**Fix:** Removed `TEXT_MESSAGE_START` from the `past_catchup` triggers. Only `STEP_STARTED` (clean step boundary) and `RUN_FINISHED` (terminal event) can trigger `past_catchup`:

```python
# FIXED
if "STEP_STARTED" in event_data:
    step_name = extract_step_name_from_sse(event_data)
    if step_name and step_name in config.node_meta:
        if config.node_meta[step_name]["index"] > catchup_node_index:
            past_catchup = True
elif "RUN_FINISHED" in event_data:
    past_catchup = True
# NOTE: TEXT_MESSAGE_START is intentionally NOT a trigger.
```

This guarantees every forwarded `STEP_FINISHED` has a matching `STEP_STARTED` in the stream. The trade-off: if we join mid-text-stream, we skip the rest of the current text message and wait for the next STEP boundary. The catch-up MESSAGES_SNAPSHOT already contains the conversation history, and the lost partial text is the agent's in-progress response — the user will see the completed version when the next STEP cycle finishes.

**Verification:** Playwright test: send message, wait 2 seconds, reload mid-stream -> 0 console errors. Template state restored with correct sections. Stream continued and completed successfully.

### 7.5 Duplicate Connect Requests (4 Requests on Reload)

**Issue:** Each page reload triggered 4 POST requests to the backend, each starting its own SSE stream. This caused overlapping event streams and, in some cases, the STEP_FINISHED error from duplicate processing.

**Root cause:** React StrictMode double-mounts components, and CopilotKit's internals also call `connectAgent()` multiple times during initialization. Without deduplication, each call to `connect()` created a new HTTP POST request.

**Fix:** `ConnectableHttpAgent` (see [Section 5.5.3](#553-connectablehttpagentts--reconnection-enabled-agent)) uses a `_connectCache` Map keyed by `threadId`. The first `connect()` call for a given thread creates the Observable and caches it. Subsequent calls return the cached Observable. `shareReplay({ bufferSize: 100, refCount: false })` ensures the Observable stays alive through StrictMode unmount/remount cycles. `finalize()` cleans up the cache entry when the Observable completes.

**Result:** 4 requests per reload reduced to 1.

### 7.6 Enriched User Message Visible on Reload

**Issue:** After reload, the chat sidebar showed the user's message with a `[CONTEXT -- current template sections...]` suffix appended — raw internal context leaked into the UI.

**Root cause:** `_handle_chat()` in `routes.py` enriches the user query with section IDs so the LLM knows what sections exist. This enriched message is stored in the checkpointer. On reconnect, `langchain_messages_to_agui()` reads the enriched message and includes it verbatim in the MESSAGES_SNAPSHOT.

**Fix:** Two changes:
1. `langchain_messages_to_agui()` in `events.py` strips the `[CONTEXT ...]` suffix from user messages before emitting them in snapshots.
2. Duplicate query detection in `_handle_chat()` strips the `[CONTEXT` prefix from the stored last-human message before comparing with the clean incoming query.

---

## 8. Library Analysis

### 8.1 ag-ui-protocol (ag_ui.core)

**What the library exports:**

- **Event types** (Pydantic models): `RunStartedEvent`, `RunFinishedEvent`, `RunErrorEvent`, `TextMessageStartEvent`, `TextMessageContentEvent`, `TextMessageEndEvent`, `ToolCallStartEvent`, `ToolCallArgsEvent`, `ToolCallEndEvent`, `ToolCallResultEvent`, `StateSnapshotEvent`, `StateDeltaEvent`, `MessagesSnapshotEvent`, `StepStartedEvent`, `StepFinishedEvent`, `CustomEvent`, `ActivitySnapshotEvent`, reasoning events, etc.
- **Message types**: `UserMessage`, `AssistantMessage`, `ToolMessage`, `DeveloperMessage`.
- **Input type**: `RunAgentInput` — the standardized request shape (thread_id, run_id, messages, state, tools, context, forwarded_props).
- **`EventType` enum** — String constants for all event types.
- **`Tool` model** — Schema for tool definitions (name, description, parameters).

**What the project builds on top:**

- `EventEmitter` — A convenience wrapper combining event construction + encoding into one-liners. Saves ~1 line per emit call.

**Verdict:** The library is used as intended. The `EventEmitter` wrapper is a thin convenience layer.

### 8.2 ag-ui-langgraph (ag_ui_langgraph)

**What the library exports:**

- **`LangGraphAgent`** — Wraps a `CompiledStateGraph`, implements `run(input) -> AsyncGenerator` that translates LangGraph events into AG-UI events.
- **`CustomEventNames.ManuallyEmitState`** — The `"manually_emit_state"` string constant. When `dispatch_custom_event("manually_emit_state", data)` is called inside a tool, `LangGraphAgent` immediately yields a `StateSnapshotEvent`, bypassing the normal node-exit snapshot suppression.
- **`add_langgraph_fastapi_endpoint`** — Creates a FastAPI POST endpoint (NOT used by this project).

**What the project builds on top:**

- **`EventAdapter`** — Wraps `LangGraphAgent.run()` with filtering: MESSAGES_SNAPSHOT suppression, TOOL_CALL suppression (mode-dependent), STATE_SNAPSHOT extraction, reset injection, custom event translation.
- **`forwarded_props` workaround** — Passes template via `RunAgentInput.forwarded_props` to bypass `filter_object_by_schema_keys`.
- **Custom HTTP layer** — The library's `add_langgraph_fastapi_endpoint` is NOT used. The project builds its own endpoint with PubSub integration, reconnection logic, and event filtering.
- **ManuallyEmitState** — Used extensively for mid-stream canvas updates. This is a library feature that the project relies on heavily.

**Verdict:** The project uses `LangGraphAgent` as a pure event translator (LangGraph -> AG-UI) and relies on ManuallyEmitState for incremental state delivery. The library's built-in endpoint is unused — the project builds its own HTTP layer for PubSub-based streaming and reconnection.

### 8.3 CopilotKit React (@copilotkit/react-core, react-ui)

**What the library exports (used by this project):**

- **`CopilotKit` provider** — React context provider. Props used: `runtimeUrl`, `selfManagedAgents`, `agent`, `threadId`.
- **`CopilotSidebar`** — Chat UI component with message display, input field, and configurable labels/instructions.
- **`useCoAgent<T>(config)`** — Hook for bidirectional state sync. Returns `{ state: T, setState }`. KEY MECHANISM: When the agent emits STATE_SNAPSHOT, `state` updates automatically. This is how ManuallyEmitState mid-stream snapshots drive incremental canvas updates.
- **`useCopilotChat()`** — Hook returning `{ isLoading }` for tracking agent activity.

**What the library provides but the project does NOT use:**

- `@copilotkit/runtime` — Deliberately excluded.
- `useFrontendTool` — Removed. Backend handles all tools via ManuallyEmitState.
- `useCopilotAction`, `useCopilotReadable` — Not needed.

**What the project builds on top:**

- **`ConnectableHttpAgent`** — Subclass of `@ag-ui/client`'s `HttpAgent` (not CopilotKit itself) that implements `connect()`. CopilotKit delegates agent communication to this.
- **Thread management** (`useAgentThread`) — URL-based thread tracking.
- **Mode switching** — Forces CopilotKit remount via `key={threadId-mode}`.
- **Window-based mode communication** — Works around CopilotKit's provider boundary.

**Verdict:** CopilotKit provides `useCoAgent` (critical for STATE_SNAPSHOT -> React state sync), the chat UI, and agent lifecycle management. The `selfManagedAgents` prop enables direct backend connection. The project uses CopilotKit as a UI/state layer while handling all agent communication, tool execution, and reconnection itself.

### 8.4 LangGraph (langgraph)

**What the library provides (used by this project):**

- **`create_react_agent(model, tools, state_schema, prompt, checkpointer)`** — Creates a ReAct agent graph that loops between LLM calls and tool execution.
- **`StateGraph`** — For building custom graph topologies (analysis and quality sub-graphs).
- **`MemorySaver`** — In-memory checkpointer for state persistence across turns and reconnection.
- **`ToolRuntime`** — Injected into tool functions, provides `runtime.state` and `runtime.tool_call_id`.
- **`Command`** — Returned by tools to atomically update graph state.
- **`add_messages` reducer** — Message list reducer with deduplication.
- **Graph composition** — Fan-out/fan-in and linear pipelines via `add_edge` and `add_conditional_edges`.
- **`graph.aget_state(config)`** — Reads checkpointer state for reconnection catch-up.

**What the project builds on top:**

- **Custom state reducers** — `_last_template` and `_last_int` handle concurrent tool updates.
- **`forwarded_props` workaround** — Bypasses `create_react_agent`'s fixed input schema.
- **Sub-graph invocation via tools** — `analyze_template` and `quality_check` build, compile, and `ainvoke()` sub-graphs inside tool execution (manual composition pattern).
- **ManuallyEmitState integration** — `dispatch_custom_event("manually_emit_state", ...)` from within tools leverages LangGraph's custom event dispatch to trigger `ag_ui_langgraph`'s immediate STATE_SNAPSHOT emission.

**Verdict:** LangGraph provides the core graph execution framework, ReAct agent pattern, checkpointing (critical for reconnection), and tool runtime. The project uses these as intended. The custom reducers and `forwarded_props` workaround address specific integration challenges with the AG-UI bridge layer.
