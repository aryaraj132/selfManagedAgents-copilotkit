# FE-Only Tools: Trip Planner Agent

## Overview

A new agent mode ("Trip Planner") demonstrating **frontend-only tool execution** using LangGraph `interrupt()` and CopilotKit's `useCopilotAction`. Unlike existing agents where tools execute on the backend, this agent's tools execute entirely on the frontend — updating UI controls, extracting data, and returning results to the backend LLM via an interrupt/resume cycle.

## Architecture

### Flow

```
User sends message
  → Backend receives query + FE tool schemas (from request body)
  → LLM called with tool schemas bound
  → LLM responds with tool calls
  → fe_tools node emits TOOL_CALL events, calls interrupt()
  → Graph checkpoints, SSE streams tool calls to FE
  → CopilotKit useCopilotAction handlers execute tools on FE
  → FE sends tool results back via new HTTP request (requestType: "resume")
  → Backend resumes graph with Command(resume=tool_results)
  → LLM sees results, continues reasoning or responds with text
  → Repeat until LLM produces final text response (no tool calls)
```

### Parallel Tool Execution

The LLM can produce multiple tool calls in a single AIMessage. The `fe_tools` node:
1. Emits TOOL_CALL events for ALL tool calls in the batch
2. Calls `interrupt()` once with ALL pending tool calls
3. FE executes all tools in parallel
4. FE sends all results in a single resume request
5. Backend constructs ToolMessages for each result and resumes

## Backend Design

### New Files

- `backend/src/agui_client_demo/agent/trip_planner/` — new agent directory
  - `state.py` — TripPlannerState TypedDict
  - `graph.py` — Custom StateGraph (agent + fe_tools nodes)
  - `routes.py` — FastAPI endpoints (chat + resume + connect)

### State Schema

```python
class TripPlannerState(TypedDict):
    messages: Annotated[list, add_messages]
    trip: dict | None  # Full trip state for FE reconstruction
```

The `trip` dict structure:
```python
{
    "destination": str | None,
    "dates": {"start": str, "end": str, "total_days": int} | None,
    "budget": {"total": float, "currency": str, "per_day": float} | None,
    "activities": [
        {"id": str, "day": int, "name": str, "time": str, "cost": float, "category": str}
    ],
    "summary": {"total_cost": float, "days": int, "activity_count": int} | None,
}
```

### Graph Structure

Custom `StateGraph` with 3 nodes:

```
START → agent → should_continue → fe_tools → agent (loop)
                                → END
```

**`agent` node:**
- Binds FE tool schemas (received from request) to the LLM
- Calls LLM with messages + system prompt
- Returns AIMessage (with or without tool calls)

**`should_continue` conditional edge:**
- If AIMessage has tool_calls → route to `fe_tools`
- If no tool_calls → route to `END`

**`fe_tools` node:**
- Extracts tool calls from last AIMessage
- Calls `interrupt({"tool_calls": [...]})` — graph pauses
- On resume: receives `{"tool_results": [...]}` from FE
- Constructs ToolMessage for each result, updates trip state
- Returns updated messages + trip state → loops back to agent

### Routes

**`POST /api/v1/trip-planner`** — Main endpoint

Handles 3 request types via `metadata.requestType`:
- `"connect"` — Reconnect/reload handler
- `"chat"` — New user message, starts graph
- `"resume"` — FE tool results, resumes from interrupt

**Connect handler:**
- Uses existing `handle_checkpointer_connect` with trip-planner-specific config
- Additionally checks for interrupt state — if graph is paused at interrupt, re-emits pending TOOL_CALL events

**Chat handler:**
- Creates `RunAgentInput` with FE tool schemas from request body
- Runs graph via EventAdapter, streams events via pub/sub

**Resume handler:**
- Extracts tool_results from request body
- Calls `graph.ainvoke(Command(resume={"tool_results": results}), config)` 
- Streams resulting events via pub/sub

### Event Adapter Changes

The existing `EventAdapter` works for streaming tool call events — `suppress_tool_calls=False`. No changes needed. The difference is that TOOL_CALL_RESULT events won't come from the backend (tools don't execute there); instead the FE sends results via the resume endpoint.

### Registration in main.py

```python
# In lifespan():
tp_checkpointer = MemorySaver()
tp_graph = build_trip_planner(checkpointer=tp_checkpointer)
app.state.tp_graph = tp_graph
# No LangGraphAgent wrapper needed — custom graph, not create_react_agent
```

## Frontend Design

### New Files

- `frontend/src/components/TripPlannerContent.tsx` — Main trip planner layout
- `frontend/src/components/trip-planner/` — Trip planner specific components
  - `TripControls.tsx` — Left panel (date picker, budget slider, destination)
  - `TripItinerary.tsx` — Center panel (activity cards, day-by-day view)
  - `TripSummary.tsx` — Summary card component

### App.tsx Changes

- Add `"trip-planner"` to the mode union type
- Add trip planner agent URL mapping
- Render `<TripPlannerContent>` when mode is `"trip-planner"`

### Nav.tsx Changes

- Add third button: "Trip Planner"

### UI Layout

```
┌─────────────────────────────────────────────────────────────┐
│  AG-UI Client Demo    [FE Tools] [BE Only] [Trip Planner]   │
├──────────────┬──────────────────────────┬───────────────────┤
│  Controls    │  Itinerary               │  Chat (Sidebar)   │
│              │                          │                   │
│ Destination: │  Day 1 - May 1           │  You: Plan a trip │
│ [Tokyo    ]  │  ┌──────────────────┐    │  to Tokyo...      │
│              │  │ Visit Senso-ji   │    │                   │
│ Dates:       │  │ 9:00 AM - $0     │    │  AI: I'll set up  │
│ [May 1-3   ] │  └──────────────────┘    │  your trip...     │
│              │  ┌──────────────────┐    │                   │
│ Budget:      │  │ Tsukiji Market   │    │                   │
│ [$2000 ━━━]  │  │ 12:00 PM - $30   │    │                   │
│ Per day: $667│  └──────────────────┘    │                   │
│              │                          │                   │
│ ┌──────────┐ │  Day 2 - May 2           │                   │
│ │ Summary  │ │  ...                     │                   │
│ │ 3 days   │ │                          │                   │
│ │ 6 acts   │ │                          │                   │
│ │ $1,850   │ │                          │                   │
│ └──────────┘ │                          │                   │
└──────────────┴──────────────────────────┴───────────────────┘
```

### FE Tool Definitions (registered via useCopilotAction)

**`set_date_range`**
- Parameters: `{start_date: string, end_date: string}`
- Handler: Updates date picker state, calculates total_days
- Returns: `{start: "2026-05-01", end: "2026-05-03", total_days: 3}`

**`set_budget`**
- Parameters: `{amount: number, currency: string}`
- Handler: Updates budget slider value
- Returns: `{budget: 2000, currency: "USD", per_day_budget: 667}`

**`add_destination`**
- Parameters: `{name: string, country: string}`
- Handler: Updates destination display
- Returns: `{destination: "Tokyo, Japan", confirmed: true}`

**`add_activity`**
- Parameters: `{day: number, name: string, time: string, cost: number, category: string}`
- Handler: Adds activity card to itinerary for the specified day
- Returns: `{activity_id: "<uuid>", day: 1, name: "Visit Senso-ji", time: "09:00", cost: 0, category: "sightseeing"}`

**`update_activity`**
- Parameters: `{activity_id: string, name?: string, time?: string, cost?: number}`
- Handler: Updates existing activity card
- Returns: updated activity object

**`show_summary`**
- Parameters: `{total_cost: number, total_days: number, activity_count: number, highlights: string[]}`
- Handler: Renders summary card in controls panel
- Returns: `{summary_shown: true}`

### State Management

- `useState` hooks for all UI state (dates, budget, destination, activities, summary)
- `useCoAgent<TripState>` for syncing trip state with backend (enables reconnect/reload)
- `useCopilotAction` for each tool — handlers update local state AND return data to LLM
- On STATE_SNAPSHOT from reconnect: reconstruct all UI state from the trip object

### Tool Registration

Tools are registered via `useCopilotAction` which automatically:
1. Sends tool schemas to backend in request body
2. Listens for TOOL_CALL events matching tool names
3. Executes handler functions when tool calls arrive
4. Sends results back to the backend (triggering resume)

## Durability & Reconnection

### 4 Reconnect States

| State | Detection | Behavior |
|---|---|---|
| Active run, pre-interrupt | Active run, graph not paused | Tier 1: catch-up + live events |
| Active run, at interrupt | Active run, checkpoint.next includes interrupt node | Catch-up + re-emit pending TOOL_CALL events |
| Completed run | No active run, checkpoint exists | Tier 2: full catch-up + RUN_FINISHED |
| No state | Nothing | Tier 3: empty |

### Interrupt-Aware Reconnect

When the graph is paused at `interrupt()`:
1. Checkpoint contains the interrupt payload (`{tool_calls: [...]}`)
2. Reconnect handler detects `checkpoint.next == ("fe_tools",)` — graph is at interrupt
3. Emits synthetic catch-up: RUN_STARTED, MESSAGES_SNAPSHOT, STATE_SNAPSHOT
4. Re-emits TOOL_CALL_START/ARGS/END events from the interrupt payload
5. FE's `useCopilotAction` handlers fire, execute tools, send results
6. Resume continues the graph normally

### What Survives Reload

- FE reload: Full reconstruction via checkpointer + pub/sub reconnect
- Mid-stream: Catches up via Tier 1 reconnect
- Mid-tool-call (at interrupt): Re-emits tool calls, FE re-executes
- After completion: Full state from checkpoint
- Backend restart: State lost (MemorySaver is in-memory) — acceptable per requirements

## Testing (Playwright E2E)

### Test Infrastructure

- Tests in `frontend/e2e/`
- Playwright config in `frontend/playwright.config.ts`
- Tests assume backend + frontend running (via `webServer` config or manual start)

### 10 Test Scenarios

1. **Basic FE tool execution** — Send planning message, verify UI updates (date picker, budget slider, activity cards)
2. **Tool result → LLM continuation** — Verify LLM receives tool results and uses them for subsequent reasoning
3. **Parallel tool execution** — Verify multiple tools fire simultaneously, all results returned together
4. **Error handling** — FE tool throws error, verify agent recovers gracefully
5. **Multiple conversation turns** — Plan → modify dates → adjust budget → verify cumulative state
6. **Reload mid-stream** — Reload during text streaming, verify state reconstructs
7. **Reload mid-tool-call** — Reload at interrupt, verify tool calls re-emit and execute
8. **Reload after completion** — Complete session, reload, verify full state
9. **No-reload comparison** — Same flow without reload to baseline expected behavior
10. **Existing agents regression** — FE-tools and BE-only template editors still work

### Test Approach

- Mock LLM responses to get deterministic tool calls (or use real LLM with specific prompts)
- Use Playwright's page.waitForSelector to detect UI updates
- Reload via page.reload() at specific points
- Verify state via DOM assertions (date picker values, budget slider position, activity card content)

## File Changes Summary

### New Files
- `backend/src/agui_client_demo/agent/trip_planner/__init__.py`
- `backend/src/agui_client_demo/agent/trip_planner/state.py`
- `backend/src/agui_client_demo/agent/trip_planner/graph.py`
- `backend/src/agui_client_demo/agent/trip_planner/routes.py`
- `frontend/src/components/TripPlannerContent.tsx`
- `frontend/src/components/trip-planner/TripControls.tsx`
- `frontend/src/components/trip-planner/TripItinerary.tsx`
- `frontend/src/components/trip-planner/TripSummary.tsx`
- `frontend/e2e/trip-planner.spec.ts`
- `frontend/e2e/existing-agents.spec.ts`
- `frontend/playwright.config.ts`

### Modified Files
- `backend/src/agui_client_demo/main.py` — Register trip planner graph + routes
- `frontend/src/App.tsx` — Add trip-planner mode, route to TripPlannerContent
- `frontend/src/components/Nav.tsx` — Add "Trip Planner" button
- `frontend/src/hooks/useAgentThread.ts` — No changes needed (generic)
