# AG-UI Client Demo

Email template editor powered by an AI agent (LangGraph) and CopilotKit, connected **directly** from browser to FastAPI — no CopilotKit runtime middleware.

## What This Demonstrates

- **Direct browser-to-FastAPI connection** via a custom `ConnectableHttpAgent` (extends `HttpAgent` from `@ag-ui/client`)
- **AG-UI protocol** for structured agent-to-UI communication over Server-Sent Events (SSE)
- **Two operational modes**: FE-tools (tool call events visible in chat) and BE-only (tool calls suppressed)
- **Mid-stream canvas updates** via `ManuallyEmitState` — sections appear one-by-one as the agent builds the template
- **3-tier stream reconnection** — page reload mid-stream or after completion restores full state (template + chat history)
- **Backend-executed tools** — both modes run all 8 tools on the backend; `useFrontendTool` is deliberately not used

## Architecture

```
Browser (React)                         FastAPI (Python)
  CopilotKit Provider                     /api/v1/template-editor/fe-tools
    ConnectableHttpAgent  --POST-->       /api/v1/template-editor/be-only
  useCoAgent("template-editor")
    STATE_SNAPSHOT -> re-render  <--SSE   LangGraphAgent -> create_react_agent(8 tools)
                                          EventAdapter -> PubSub -> Checkpointer
```

| Layer    | Stack                                               | Port |
|----------|-----------------------------------------------------|------|
| Backend  | Python 3.13, FastAPI, LangGraph, ag-ui-langgraph    | 8000 |
| Frontend | React 19, Vite, CopilotKit, Tailwind v4             | 3000 |

## Prerequisites

- [mise](https://mise.jdx.dev/) (manages Node 22, Python 3.13, uv, just)
- An LLM provider:
  - **Anthropic** (default): set `ANTHROPIC_API_KEY`
  - **Google Vertex AI**: set `USE_VERTEX_AI=true` + configure [ADC](https://cloud.google.com/docs/authentication/application-default-credentials)
- Redis (optional — falls back to in-memory Pub/Sub)

## Setup

```bash
# Install tools via mise
mise install

# Install all dependencies (backend + frontend)
just prepare
```

## Development

```bash
# Run both backend and frontend
just dev

# Or separately
just backend   # FastAPI on :8000
just frontend  # Vite on :3000
```

## Environment Variables

| Variable            | Default                    | Description                              |
|---------------------|----------------------------|------------------------------------------|
| `ANTHROPIC_API_KEY` | —                          | Anthropic API key (required if not Vertex)|
| `USE_VERTEX_AI`     | `false`                    | Use Google Vertex AI instead of Anthropic |
| `REDIS_URL`         | `redis://localhost:6379`   | Redis for Pub/Sub (falls back to in-memory) |
| `VITE_BACKEND_URL`  | `http://localhost:8000`    | Backend URL for frontend                 |

## Commands

| Command              | Description                                |
|----------------------|--------------------------------------------|
| `just dev`           | Run backend + frontend concurrently        |
| `just backend`       | Run FastAPI server                         |
| `just frontend`      | Run Vite dev server                        |
| `just check`         | Lint + format check                        |
| `just fix`           | Auto-fix lint + format issues              |
| `just test`          | Run Playwright E2E tests                   |
| `just test-install`  | Install Playwright browsers                |

## Project Structure

```
backend/
  src/agui_client_demo/
    main.py                          # FastAPI app + lifespan
    core/
      events.py                      # AG-UI event emitter
      event_adapter.py               # LangGraph-to-SSE bridge
      pubsub.py                      # Redis/in-memory Pub/Sub
      reconnect.py                   # 3-tier reconnection handler
      agent_runner.py                # Background task runner
      llm.py                         # LLM factory (Anthropic/Vertex)
    agent/template_editor/
      routes.py                      # POST endpoints (fe-tools, be-only)
      tools.py                       # 8 agent tools + ManuallyEmitState
      prompts.py                     # Dynamic system prompts
      fe_tool_agent.py               # FE-tools graph builder
      be_only_agent.py               # BE-only graph builder
      state.py                       # TemplateEditorState TypedDict
    agent/template/
      analysis_graph.py              # HTML analysis sub-graph
      quality_graph.py               # Content quality sub-graph
    schemas/
      template.py                    # Pydantic models

frontend/
  src/
    App.tsx                          # CopilotKit + ConnectableHttpAgent
    main.tsx                         # Entry point
    lib/
      ConnectableHttpAgent.ts        # HttpAgent subclass with connect()
      types.ts                       # TypeScript types
      template-components.ts         # Component definitions
    hooks/
      useAgentThread.ts              # URL-based thread management
    components/
      TemplateEditorContent.tsx      # Main editor (useCoAgent)
      TemplateEditorCanvas.tsx       # 3-column layout
      ComponentPalette.tsx           # Draggable components
      SectionDropZone.tsx            # Section list + drop targets
      TemplatePreview.tsx            # Live iframe preview
      Nav.tsx                        # Mode toggle
  e2e/
    template-editor.spec.ts          # Playwright E2E tests
```

## Documentation

See [walkthrough.md](walkthrough.md) for a comprehensive deep-dive covering:
- File-by-file code explanations with snippets
- End-to-end request lifecycle traces
- Reconnection mechanics (3-tier pattern)
- Architectural issues encountered and solutions
- Library analysis + examine (ag-ui-protocol, ag-ui-langgraph, CopilotKit, LangGraph)
