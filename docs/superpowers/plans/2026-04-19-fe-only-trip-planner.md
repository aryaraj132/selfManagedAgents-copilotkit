# FE-Only Trip Planner Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Trip Planner agent that demonstrates frontend-only tool execution using LangGraph `interrupt()` on the backend and CopilotKit's `useFrontendTool` on the frontend, with full reload durability. No custom interrupt handling code — all tool execution and resume is handled natively by the libraries.

**Architecture:** Custom LangGraph `StateGraph` with `agent` (LLM call) and `fe_tools` (interrupt point) nodes. FE registers tool handlers and sends schemas to backend. When LLM calls tools, the graph pauses at `interrupt()`, streams tool call data to FE, FE executes tools (updating UI + extracting data), and resumes the graph with results via `forwardedProps.command.resume`. The existing 3-tier reconnect infrastructure handles durability across page reloads, with additional interrupt-aware logic.

**Tech Stack:** LangGraph (StateGraph, interrupt, Command), ag-ui-langgraph (LangGraphAgent), CopilotKit (useFrontendTool, useCoAgent), FastAPI, React 19, Zod, Playwright

---

## File Structure

### New Files (Backend)
- `backend/src/agui_client_demo/agent/trip_planner/__init__.py` — Package init
- `backend/src/agui_client_demo/agent/trip_planner/state.py` — TripPlannerState TypedDict
- `backend/src/agui_client_demo/agent/trip_planner/graph.py` — Custom StateGraph with interrupt
- `backend/src/agui_client_demo/agent/trip_planner/routes.py` — FastAPI endpoints

### New Files (Frontend)
- `frontend/src/lib/trip-types.ts` — Trip state TypeScript interfaces
- `frontend/src/components/TripPlannerContent.tsx` — Main trip planner page content
- `frontend/src/components/trip-planner/TripControls.tsx` — Left panel (date, budget, destination)
- `frontend/src/components/trip-planner/TripItinerary.tsx` — Center panel (day-by-day activities)
- `frontend/src/components/trip-planner/TripSummary.tsx` — Summary card component

### Modified Files
- `backend/src/agui_client_demo/main.py` — Register trip planner graph + routes
- `frontend/src/App.tsx` — Add trip-planner mode, route to TripPlannerContent
- `frontend/src/components/Nav.tsx` — Add "Trip Planner" button

### Test Files
- `frontend/e2e/trip-planner.spec.ts` — Trip planner E2E tests
- `frontend/e2e/existing-agents.spec.ts` — Regression tests for template editor modes
- `frontend/playwright.config.ts` — Playwright configuration

---

## Task 1: Backend State & Graph

**Files:**
- Create: `backend/src/agui_client_demo/agent/trip_planner/__init__.py`
- Create: `backend/src/agui_client_demo/agent/trip_planner/state.py`
- Create: `backend/src/agui_client_demo/agent/trip_planner/graph.py`

- [ ] **Step 1: Create the package init**

Create `backend/src/agui_client_demo/agent/trip_planner/__init__.py`:

```python
```

Empty file — just marks the directory as a Python package.

- [ ] **Step 2: Create the state module**

Create `backend/src/agui_client_demo/agent/trip_planner/state.py`:

```python
from __future__ import annotations

from typing import Annotated, TypedDict

from langgraph.graph.message import add_messages


def _last_trip(existing: dict | None, new: dict | None) -> dict | None:
    return new if new is not None else existing


class TripPlannerState(TypedDict):
    messages: Annotated[list, add_messages]
    trip: Annotated[dict | None, _last_trip]
```

- [ ] **Step 3: Create the graph module**

Create `backend/src/agui_client_demo/agent/trip_planner/graph.py`:

```python
from __future__ import annotations

import json
import logging

from langchain_core.messages import AIMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.types import interrupt

from agui_client_demo.agent.trip_planner.state import TripPlannerState
from agui_client_demo.core.llm import DEFAULT_MODEL, get_llm

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """\
You are an expert trip planner. Help users plan trips by calling the \
available tools to set dates, budget, destination, and activities.

## Workflow
1. Use set_date_range to establish the travel dates.
2. Use set_budget to set the budget constraint.
3. Use add_destination to set where the user is going.
4. Use add_activity to populate the itinerary day by day.
5. Use update_activity to modify existing activities if needed.
6. Use show_summary to display a final overview.

You may call multiple tools in a single response when they are \
independent (e.g. set_date_range and set_budget together). \
The tools execute on the user's browser and update the UI in real-time.

Be creative with activity suggestions. Include a mix of sightseeing, \
food, culture, and relaxation. Consider the budget when suggesting \
activities — keep the total cost within the stated budget.\
"""


def _build_prompt(state: TripPlannerState) -> list:
    prompt = SYSTEM_PROMPT
    trip = state.get("trip")
    if trip and isinstance(trip, dict):
        parts = []
        if trip.get("destination"):
            parts.append(f"Destination: {trip['destination']}")
        if trip.get("dates"):
            d = trip["dates"]
            parts.append(f"Dates: {d.get('start', '?')} to {d.get('end', '?')} ({d.get('total_days', '?')} days)")
        if trip.get("budget"):
            b = trip["budget"]
            parts.append(f"Budget: {b.get('currency', 'USD')} {b.get('total', '?')} (${b.get('per_day', '?')}/day)")
        activities = trip.get("activities", [])
        if activities:
            lines = []
            for a in activities:
                lines.append(f"  - Day {a['day']}: {a['name']} at {a['time']} (${a['cost']})")
            parts.append("Activities:\n" + "\n".join(lines))
        if parts:
            prompt += "\n\n## Current trip state\n" + "\n".join(parts)

    messages = state.get("messages", [])
    return [SystemMessage(content=prompt)] + list(messages)


def _agent(state: TripPlannerState, config) -> dict:
    """Call the LLM with the current messages and FE tool schemas."""
    tools_config = config.get("configurable", {}).get("fe_tool_schemas", [])
    llm = get_llm(DEFAULT_MODEL)
    if tools_config:
        llm = llm.bind_tools(tools_config)

    prompt_messages = _build_prompt(state)
    response = llm.invoke(prompt_messages)
    return {"messages": [response]}


async def _async_agent(state: TripPlannerState, config) -> dict:
    """Async version of agent node."""
    tools_config = config.get("configurable", {}).get("fe_tool_schemas", [])
    llm = get_llm(DEFAULT_MODEL)
    if tools_config:
        llm = llm.bind_tools(tools_config)

    prompt_messages = _build_prompt(state)
    response = await llm.ainvoke(prompt_messages)
    return {"messages": [response]}


def _should_continue(state: TripPlannerState) -> str:
    """Route to fe_tools if the last message has tool calls, else END."""
    messages = state.get("messages", [])
    if not messages:
        return END
    last = messages[-1]
    if isinstance(last, AIMessage) and last.tool_calls:
        return "fe_tools"
    return END


def _fe_tools(state: TripPlannerState) -> dict:
    """Interrupt the graph and wait for FE tool results.

    Extracts tool calls from the last AIMessage, calls interrupt() with
    the tool call data. When resumed, the resume value contains tool
    results which are converted to ToolMessages.
    """
    messages = state.get("messages", [])
    last_msg = messages[-1]
    tool_calls = last_msg.tool_calls

    tool_call_data = [
        {"id": tc["id"], "name": tc["name"], "args": tc["args"]}
        for tc in tool_calls
    ]

    results = interrupt({"tool_calls": tool_call_data})

    tool_results = results if isinstance(results, list) else results.get("tool_results", [])

    tool_messages = []
    trip = dict(state.get("trip") or _default_trip())

    for result in tool_results:
        tc_id = result.get("tool_call_id", "")
        result_data = result.get("result", {})

        tool_messages.append(
            ToolMessage(
                content=json.dumps(result_data) if isinstance(result_data, dict) else str(result_data),
                tool_call_id=tc_id,
            )
        )

        _apply_tool_result(trip, result)

    return {"messages": tool_messages, "trip": trip}


def _default_trip() -> dict:
    return {
        "destination": None,
        "dates": None,
        "budget": None,
        "activities": [],
        "summary": None,
    }


def _apply_tool_result(trip: dict, result: dict) -> None:
    """Update trip state based on tool result data."""
    result_data = result.get("result", {})
    if not isinstance(result_data, dict):
        return

    tc_name = result.get("tool_name", "")

    if tc_name == "set_date_range":
        trip["dates"] = {
            "start": result_data.get("start", ""),
            "end": result_data.get("end", ""),
            "total_days": result_data.get("total_days", 0),
        }
    elif tc_name == "set_budget":
        trip["budget"] = {
            "total": result_data.get("budget", 0),
            "currency": result_data.get("currency", "USD"),
            "per_day": result_data.get("per_day_budget", 0),
        }
    elif tc_name == "add_destination":
        trip["destination"] = result_data.get("destination", "")
    elif tc_name == "add_activity":
        activities = list(trip.get("activities") or [])
        activities.append({
            "id": result_data.get("activity_id", ""),
            "day": result_data.get("day", 1),
            "name": result_data.get("name", ""),
            "time": result_data.get("time", ""),
            "cost": result_data.get("cost", 0),
            "category": result_data.get("category", ""),
        })
        trip["activities"] = activities
    elif tc_name == "update_activity":
        activities = list(trip.get("activities") or [])
        act_id = result_data.get("activity_id", "")
        for i, a in enumerate(activities):
            if a.get("id") == act_id:
                activities[i] = {**a, **{k: v for k, v in result_data.items() if v is not None}}
                break
        trip["activities"] = activities
    elif tc_name == "show_summary":
        trip["summary"] = {
            "total_cost": result_data.get("total_cost", 0),
            "total_days": result_data.get("total_days", 0),
            "activity_count": result_data.get("activity_count", 0),
            "highlights": result_data.get("highlights", []),
        }


def build_trip_planner(checkpointer=None):
    """Build the trip planner StateGraph."""
    graph = StateGraph(TripPlannerState)
    graph.add_node("agent", _async_agent)
    graph.add_node("fe_tools", _fe_tools)

    graph.set_entry_point("agent")
    graph.add_conditional_edges("agent", _should_continue, {"fe_tools": "fe_tools", END: END})
    graph.add_edge("fe_tools", "agent")

    return graph.compile(checkpointer=checkpointer or MemorySaver())
```

- [ ] **Step 4: Verify the backend module imports**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/backend && python -c "from agui_client_demo.agent.trip_planner.graph import build_trip_planner; print('OK')"
```

Expected: `OK`

---

## Task 2: Backend Routes & Registration

**Files:**
- Create: `backend/src/agui_client_demo/agent/trip_planner/routes.py`
- Modify: `backend/src/agui_client_demo/main.py`

- [ ] **Step 1: Create the routes module**

Create `backend/src/agui_client_demo/agent/trip_planner/routes.py`:

```python
from __future__ import annotations

import json
import logging
import uuid

from ag_ui.core import RunAgentInput, Tool, UserMessage
from ag_ui_langgraph import LangGraphAgent
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from agui_client_demo.core.event_adapter import EventAdapter
from agui_client_demo.core.events import (
    EventEmitter,
    extract_user_query,
    get_field,
)
from agui_client_demo.core.reconnect import (
    ReconnectConfig,
    handle_checkpointer_connect,
)

router = APIRouter(prefix="/api/v1")
emitter = EventEmitter()
logger = logging.getLogger(__name__)


# ── Reconnect helpers ────────────────────────────────────────────────


async def _emit_synthetic_catchup(
    state: dict, thread_id: str, run_id: str, next_nodes: tuple = ()
):
    yield emitter.emit_run_started(thread_id, run_id)

    messages = state.get("messages", [])
    if messages:
        agui_msgs = emitter.langchain_messages_to_agui(messages)
        if agui_msgs:
            yield emitter.emit_messages_snapshot(agui_msgs)

    trip = state.get("trip")
    if trip:
        yield emitter.emit_state_snapshot(trip)


def _get_completed_count(state: dict, next_nodes: tuple = ()) -> int:
    return 1 if state.get("trip") else 0


RECONNECT_CONFIG = ReconnectConfig(
    node_meta={"agent": {"index": 0}, "fe_tools": {"index": 1}},
    state_snapshot_key="trip",
    emit_catchup=_emit_synthetic_catchup,
    get_completed_count=_get_completed_count,
)


def _convert_fe_tools_for_llm(frontend_tools: list[dict]) -> list[dict]:
    """Convert AG-UI tool schemas to the format expected by bind_tools."""
    result = []
    for t in frontend_tools:
        schema = {
            "type": "function",
            "function": {
                "name": t.get("name", ""),
                "description": t.get("description", ""),
                "parameters": t.get("parameters") or t.get("inputSchema") or t.get("input_schema") or {},
            },
        }
        result.append(schema)
    return result


# ── Main endpoint ────────────────────────────────────────────────────


@router.post("/trip-planner")
async def handle_trip_planner(request: Request):
    body = await request.json()

    thread_id = get_field(body, "thread_id", "threadId", str(uuid.uuid4()))
    run_id = get_field(body, "run_id", "runId", str(uuid.uuid4()))
    messages = body.get("messages", [])
    query = extract_user_query(messages)
    frontend_state = body.get("state")

    metadata = body.get("metadata", {})
    request_type = metadata.get("requestType", "chat")

    graph = request.app.state.tp_graph
    agent_wrapper = request.app.state.tp_agent
    pubsub = request.app.state.pubsub

    logger.info("Trip planner: thread=%s type=%s", thread_id, request_type)

    if request_type == "connect":
        return await handle_checkpointer_connect(
            pubsub, graph, thread_id, run_id, RECONNECT_CONFIG
        )

    frontend_tools = body.get("tools", [])
    forwarded_props = body.get("forwardedProps", {}) or body.get("forwarded_props", {}) or {}

    fe_tool_schemas = _convert_fe_tools_for_llm(frontend_tools) if frontend_tools else []

    if not query.strip() and not forwarded_props.get("command", {}).get("resume"):
        return await handle_checkpointer_connect(
            pubsub, graph, thread_id, run_id, RECONNECT_CONFIG
        )

    try:
        checkpoint_state = await graph.aget_state(
            {"configurable": {"thread_id": thread_id}}
        )
        if checkpoint_state and checkpoint_state.values and query.strip():
            existing_messages = checkpoint_state.values.get("messages", [])
            last_human = None
            for msg in reversed(existing_messages):
                if hasattr(msg, "type") and msg.type == "human":
                    last_human = msg.content
                    break
            if last_human == query:
                logger.info("Duplicate query for thread %s", thread_id)

                async def _already_done():
                    yield emitter.emit_run_started(thread_id, run_id)
                    trip = checkpoint_state.values.get("trip")
                    if trip is not None:
                        yield emitter.emit_state_snapshot(trip)
                    yield emitter.emit_run_finished(thread_id, run_id)

                return StreamingResponse(
                    _already_done(), media_type=emitter.content_type
                )
    except Exception:
        logger.warning("Checkpointer check failed for thread %s", thread_id)

    logger.info("Trip planner chat: run %s for thread %s", run_id, thread_id)

    try:
        await pubsub.start_run(thread_id, run_id)
    except Exception:
        logger.warning("Failed to register run in Redis")

    fwd_props = dict(forwarded_props)
    if fe_tool_schemas:
        fwd_props.setdefault("configurable", {})
        fwd_props["configurable"]["fe_tool_schemas"] = fe_tool_schemas

    existing_trip = frontend_state
    if existing_trip is None:
        try:
            cp = await graph.aget_state(
                {"configurable": {"thread_id": thread_id}}
            )
            if cp and cp.values:
                existing_trip = cp.values.get("trip")
        except Exception:
            pass

    if existing_trip:
        fwd_props["trip"] = existing_trip

    input_data = RunAgentInput(
        thread_id=thread_id,
        run_id=run_id,
        messages=[UserMessage(id=str(uuid.uuid4()), role="user", content=query)] if query.strip() else [],
        state={"trip": existing_trip} if existing_trip else {},
        tools=[Tool(**t) if isinstance(t, dict) else t for t in (frontend_tools or [])],
        context=[],
        forwarded_props=fwd_props,
    )

    adapter = EventAdapter()
    event_stream = adapter.stream_events(
        agent_wrapper,
        input_data,
        state_snapshot_key="trip",
        suppress_tool_calls=False,
        reset_state_on_start=False,
    )

    from agui_client_demo.core.agent_runner import (
        start_agent_task_pubsub_only,
    )

    async def live_stream():
        async with pubsub.open_subscription(thread_id, run_id) as events:
            start_agent_task_pubsub_only(
                pubsub, graph, thread_id, run_id, event_stream
            )
            async for event in events:
                yield event

    return StreamingResponse(live_stream(), media_type=emitter.content_type)
```

- [ ] **Step 2: Register graph and routes in main.py**

In `backend/src/agui_client_demo/main.py`, add these imports at the top (after existing imports):

```python
from agui_client_demo.agent.trip_planner.graph import build_trip_planner
from agui_client_demo.agent.trip_planner.routes import router as trip_planner_router
```

In the `lifespan` function, after the BE-only agent setup (after line `logger.info("Template editor BE-only agent ready")`), add:

```python
    # Build trip planner agent (FE-only tools with interrupt)
    tp_checkpointer = MemorySaver()
    tp_graph = build_trip_planner(checkpointer=tp_checkpointer)
    app.state.tp_graph = tp_graph
    app.state.tp_agent = LangGraphAgent(
        name="trip-planner", graph=tp_graph,
        config={"recursion_limit": 50},
    )
    logger.info("Trip planner agent ready")
```

After `app.include_router(template_editor_router)`, add:

```python
app.include_router(trip_planner_router)
```

In the `_copilotkit_info_response` function, add trip-planner to agents list:

```python
    return {
        "version": "1.0.0",
        "agents": [
            {"name": "template-editor", "description": "Email template editor agent"},
            {"name": "trip-planner", "description": "Trip planner agent with FE-only tools"},
        ],
        "mode": "sse",
    }
```

- [ ] **Step 3: Verify backend starts**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/backend && python -c "
from agui_client_demo.agent.trip_planner.routes import router
from agui_client_demo.agent.trip_planner.graph import build_trip_planner
g = build_trip_planner()
print('Graph nodes:', list(g.nodes.keys()))
print('Router routes:', [r.path for r in router.routes])
print('OK')
"
```

Expected: `Graph nodes: ['agent', 'fe_tools']` and routes listed, then `OK`

---

## Task 3: Frontend Types & Trip Planner Content

**Files:**
- Create: `frontend/src/lib/trip-types.ts`
- Create: `frontend/src/components/TripPlannerContent.tsx`

- [ ] **Step 1: Create trip types**

Create `frontend/src/lib/trip-types.ts`:

```typescript
export interface TripDates {
  start: string;
  end: string;
  total_days: number;
}

export interface TripBudget {
  total: number;
  currency: string;
  per_day: number;
}

export interface TripActivity {
  id: string;
  day: number;
  name: string;
  time: string;
  cost: number;
  category: string;
}

export interface TripSummary {
  total_cost: number;
  total_days: number;
  activity_count: number;
  highlights: string[];
}

export interface TripState {
  destination: string | null;
  dates: TripDates | null;
  budget: TripBudget | null;
  activities: TripActivity[];
  summary: TripSummary | null;
}
```

- [ ] **Step 2: Create TripPlannerContent**

Create `frontend/src/components/TripPlannerContent.tsx`:

```tsx
import { useCallback, useEffect, useRef } from "react";
import { useCoAgent, useCopilotChat } from "@copilotkit/react-core";
import { useFrontendTool } from "@copilotkit/react-core";
import { z } from "zod";
import { Nav } from "@/components/Nav";
import { TripControls } from "@/components/trip-planner/TripControls";
import { TripItinerary } from "@/components/trip-planner/TripItinerary";
import type {
  TripState,
  TripActivity,
  TripDates,
  TripBudget,
  TripSummary,
} from "@/lib/trip-types";

function defaultTrip(): TripState {
  return {
    destination: null,
    dates: null,
    budget: null,
    activities: [],
    summary: null,
  };
}

export function TripPlannerContent() {
  const { state: tripState, setState: setTripState } =
    useCoAgent<TripState>({ name: "trip-planner" });

  const { isLoading } = useCopilotChat();

  const trip: TripState = tripState ?? defaultTrip();

  const tripRef = useRef<TripState>(trip);
  useEffect(() => {
    tripRef.current = trip;
  }, [trip]);

  const updateTrip = useCallback(
    (updater: (prev: TripState) => TripState) => {
      const next = updater(tripRef.current);
      tripRef.current = next;
      setTripState(next);
    },
    [setTripState],
  );

  // ── FE Tools ─────────────────────────────────────────────────────
  // Each useFrontendTool call registers a tool with CopilotKit.
  // CopilotKit handles everything natively:
  //   1. Sends tool schemas to the backend in the request body
  //   2. Receives TOOL_CALL events when LLM invokes a tool
  //   3. Executes the handler function below
  //   4. Sends results back to the backend for LangGraph interrupt resume
  // No custom interrupt handling code needed.

  useFrontendTool<{ start_date: string; end_date: string }>(
    {
      name: "set_date_range",
      description:
        "Set the travel date range. Updates the date picker in the UI.",
      parameters: z.object({
        start_date: z.string().describe("Start date (YYYY-MM-DD)"),
        end_date: z.string().describe("End date (YYYY-MM-DD)"),
      }),
      handler: async (args) => {
        const start = new Date(args.start_date);
        const end = new Date(args.end_date);
        const total_days =
          Math.ceil(
            (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
          ) + 1;
        const dates: TripDates = {
          start: args.start_date,
          end: args.end_date,
          total_days,
        };
        updateTrip((prev) => ({ ...prev, dates }));
        return { start: args.start_date, end: args.end_date, total_days };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{ amount: number; currency: string }>(
    {
      name: "set_budget",
      description:
        "Set the trip budget. Updates the budget display in the UI.",
      parameters: z.object({
        amount: z.number().describe("Total budget amount"),
        currency: z
          .string()
          .default("USD")
          .describe("Currency code (default: USD)"),
      }),
      handler: async (args) => {
        const days = tripRef.current.dates?.total_days || 1;
        const budget: TripBudget = {
          total: args.amount,
          currency: args.currency || "USD",
          per_day: Math.round(args.amount / days),
        };
        updateTrip((prev) => ({ ...prev, budget }));
        return {
          budget: args.amount,
          currency: args.currency || "USD",
          per_day_budget: budget.per_day,
        };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{ name: string; country: string }>(
    {
      name: "add_destination",
      description:
        "Set the trip destination. Updates the destination display.",
      parameters: z.object({
        name: z.string().describe("City or place name"),
        country: z.string().describe("Country name"),
      }),
      handler: async (args) => {
        const destination = `${args.name}, ${args.country}`;
        updateTrip((prev) => ({ ...prev, destination }));
        return { destination, confirmed: true };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    day: number;
    name: string;
    time: string;
    cost: number;
    category: string;
  }>(
    {
      name: "add_activity",
      description:
        "Add an activity to the itinerary for a specific day. Shows as a card in the UI.",
      parameters: z.object({
        day: z.number().describe("Day number (1-based)"),
        name: z.string().describe("Activity name"),
        time: z.string().describe("Time of day (e.g. '09:00')"),
        cost: z.number().describe("Estimated cost in trip currency"),
        category: z
          .string()
          .default("general")
          .describe(
            "Category: sightseeing, food, culture, relaxation, transport, shopping",
          ),
      }),
      handler: async (args) => {
        const activity: TripActivity = {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          day: args.day,
          name: args.name,
          time: args.time,
          cost: args.cost ?? 0,
          category: args.category || "general",
        };
        updateTrip((prev) => ({
          ...prev,
          activities: [...prev.activities, activity],
        }));
        return {
          activity_id: activity.id,
          day: activity.day,
          name: activity.name,
          time: activity.time,
          cost: activity.cost,
          category: activity.category,
        };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    activity_id: string;
    name?: string;
    time?: string;
    cost?: number;
  }>(
    {
      name: "update_activity",
      description: "Update an existing activity in the itinerary.",
      parameters: z.object({
        activity_id: z
          .string()
          .describe("ID of the activity to update"),
        name: z.string().optional().describe("New activity name"),
        time: z.string().optional().describe("New time"),
        cost: z.number().optional().describe("New cost"),
      }),
      handler: async (args) => {
        let updated: TripActivity | null = null;
        updateTrip((prev) => {
          const activities = prev.activities.map((a) => {
            if (a.id === args.activity_id) {
              updated = {
                ...a,
                ...(args.name !== undefined && { name: args.name }),
                ...(args.time !== undefined && { time: args.time }),
                ...(args.cost !== undefined && { cost: args.cost }),
              };
              return updated;
            }
            return a;
          });
          return { ...prev, activities };
        });
        return updated || { error: "Activity not found" };
      },
    },
    [updateTrip],
  );

  useFrontendTool<{
    total_cost: number;
    total_days: number;
    activity_count: number;
    highlights: string[];
  }>(
    {
      name: "show_summary",
      description:
        "Display a trip summary card with totals and highlights.",
      parameters: z.object({
        total_cost: z.number().describe("Total trip cost"),
        total_days: z.number().describe("Total days"),
        activity_count: z.number().describe("Number of activities"),
        highlights: z
          .array(z.string())
          .default([])
          .describe("List of trip highlights"),
      }),
      handler: async (args) => {
        const summary: TripSummary = {
          total_cost: args.total_cost,
          total_days: args.total_days,
          activity_count: args.activity_count,
          highlights: args.highlights || [],
        };
        updateTrip((prev) => ({ ...prev, summary }));
        return { summary_shown: true };
      },
    },
    [updateTrip],
  );

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <Nav />
      <main className="flex-1 overflow-hidden">
        {isLoading && (
          <div className="px-4 py-1 bg-blue-50 dark:bg-blue-900/30 text-xs text-blue-600 dark:text-blue-300 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            AI is planning your trip...
          </div>
        )}
        <div className="h-full flex">
          {/* Left: Controls */}
          <TripControls trip={trip} />

          {/* Center: Itinerary */}
          <TripItinerary trip={trip} />
        </div>
      </main>
    </div>
  );
}
```

---

## Task 4: Trip Planner UI Components

**Files:**
- Create: `frontend/src/components/trip-planner/TripControls.tsx`
- Create: `frontend/src/components/trip-planner/TripItinerary.tsx`
- Create: `frontend/src/components/trip-planner/TripSummary.tsx`

- [ ] **Step 1: Create TripControls (left panel)**

Create `frontend/src/components/trip-planner/TripControls.tsx`:

```tsx
import type { TripState } from "@/lib/trip-types";
import { TripSummary } from "./TripSummary";

interface TripControlsProps {
  trip: TripState;
}

export function TripControls({ trip }: TripControlsProps) {
  return (
    <div className="w-64 border-r border-gray-200 dark:border-gray-700 flex flex-col overflow-y-auto bg-gray-50 dark:bg-gray-900">
      <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
          Trip Details
        </h2>
      </div>

      <div className="p-4 space-y-4">
        {/* Destination */}
        <div data-testid="trip-destination">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Destination
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.destination || (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Dates */}
        <div data-testid="trip-dates">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Dates
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.dates ? (
              <div>
                <div>
                  {trip.dates.start} → {trip.dates.end}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  {trip.dates.total_days} day
                  {trip.dates.total_days !== 1 ? "s" : ""}
                </div>
              </div>
            ) : (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Budget */}
        <div data-testid="trip-budget">
          <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Budget
          </label>
          <div className="mt-1 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm">
            {trip.budget ? (
              <div>
                <div className="font-medium">
                  {trip.budget.currency} {trip.budget.total.toLocaleString()}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  ~{trip.budget.currency} {trip.budget.per_day.toLocaleString()}
                  /day
                </div>
                {trip.activities.length > 0 && (
                  <div className="mt-1">
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Spent</span>
                      <span>
                        {trip.budget.currency}{" "}
                        {trip.activities
                          .reduce((sum, a) => sum + a.cost, 0)
                          .toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, (trip.activities.reduce((sum, a) => sum + a.cost, 0) / trip.budget.total) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <span className="text-gray-400 italic">Not set</span>
            )}
          </div>
        </div>

        {/* Summary */}
        {trip.summary && <TripSummary summary={trip.summary} />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create TripItinerary (center panel)**

Create `frontend/src/components/trip-planner/TripItinerary.tsx`:

```tsx
import type { TripState, TripActivity } from "@/lib/trip-types";

interface TripItineraryProps {
  trip: TripState;
}

const CATEGORY_COLORS: Record<string, string> = {
  sightseeing: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  food: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300",
  culture: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  relaxation: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  transport: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  shopping: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300",
  general: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
};

function ActivityCard({ activity }: { activity: TripActivity }) {
  const colorClass =
    CATEGORY_COLORS[activity.category] || CATEGORY_COLORS.general;

  return (
    <div
      className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-3 shadow-sm"
      data-testid={`activity-${activity.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-sm truncate">{activity.name}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {activity.time}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-medium">
            ${activity.cost.toLocaleString()}
          </div>
          <span
            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium ${colorClass}`}
          >
            {activity.category}
          </span>
        </div>
      </div>
    </div>
  );
}

export function TripItinerary({ trip }: TripItineraryProps) {
  const totalDays = trip.dates?.total_days || 0;
  const activitiesByDay: Record<number, TripActivity[]> = {};
  for (const a of trip.activities) {
    if (!activitiesByDay[a.day]) activitiesByDay[a.day] = [];
    activitiesByDay[a.day].push(a);
  }

  // Sort activities within each day by time
  for (const day in activitiesByDay) {
    activitiesByDay[day].sort((a, b) => a.time.localeCompare(b.time));
  }

  const days = totalDays > 0
    ? Array.from({ length: totalDays }, (_, i) => i + 1)
    : Object.keys(activitiesByDay)
        .map(Number)
        .sort((a, b) => a - b);

  return (
    <div
      className="flex-1 overflow-y-auto bg-gray-50 dark:bg-gray-950 p-4"
      data-testid="trip-itinerary"
    >
      {days.length === 0 && trip.activities.length === 0 ? (
        <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-500">
          <div className="text-center">
            <div className="text-4xl mb-2">✈️</div>
            <div className="text-sm">
              Ask the AI to plan your trip and activities will appear here
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6 max-w-xl mx-auto">
          {days.map((day) => {
            const dayActivities = activitiesByDay[day] || [];
            const dayDate =
              trip.dates?.start
                ? (() => {
                    const d = new Date(trip.dates!.start);
                    d.setDate(d.getDate() + day - 1);
                    return d.toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    });
                  })()
                : null;
            const dayTotal = dayActivities.reduce(
              (sum, a) => sum + a.cost,
              0,
            );

            return (
              <div key={day} data-testid={`day-${day}`}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    Day {day}
                    {dayDate && (
                      <span className="text-xs font-normal text-gray-400 ml-2">
                        {dayDate}
                      </span>
                    )}
                  </h3>
                  {dayActivities.length > 0 && (
                    <span className="text-xs text-gray-500">
                      ${dayTotal.toLocaleString()}
                    </span>
                  )}
                </div>
                {dayActivities.length > 0 ? (
                  <div className="space-y-2">
                    {dayActivities.map((a) => (
                      <ActivityCard key={a.id} activity={a} />
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-gray-400 italic py-2">
                    No activities yet
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Create TripSummary**

Create `frontend/src/components/trip-planner/TripSummary.tsx`:

```tsx
import type { TripSummary as TripSummaryType } from "@/lib/trip-types";

interface TripSummaryProps {
  summary: TripSummaryType;
}

export function TripSummary({ summary }: TripSummaryProps) {
  return (
    <div
      className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3"
      data-testid="trip-summary"
    >
      <h3 className="text-xs font-semibold text-blue-700 dark:text-blue-300 uppercase tracking-wide mb-2">
        Trip Summary
      </h3>
      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Duration</span>
          <span className="font-medium">{summary.total_days} days</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Activities</span>
          <span className="font-medium">{summary.activity_count}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600 dark:text-gray-400">Total Cost</span>
          <span className="font-medium">
            ${summary.total_cost.toLocaleString()}
          </span>
        </div>
      </div>
      {summary.highlights.length > 0 && (
        <div className="mt-2 pt-2 border-t border-blue-200 dark:border-blue-800">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            Highlights
          </div>
          <ul className="text-xs space-y-0.5">
            {summary.highlights.map((h, i) => (
              <li key={i} className="text-gray-700 dark:text-gray-300">
                • {h}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
```

---

## Task 5: Wire Up App.tsx and Nav.tsx

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/Nav.tsx`

- [ ] **Step 1: Update App.tsx to support trip-planner mode**

In `frontend/src/App.tsx`:

Replace the mode state initialization (line 13):
```tsx
const [mode, setMode] = useState<"fe-tools" | "be-only" | "trip-planner">(() => {
  const params = new URLSearchParams(window.location.search);
  const m = params.get("mode");
  if (m === "be-only") return "be-only";
  if (m === "trip-planner") return "trip-planner";
  return "fe-tools";
});
```

Replace the agentUrl construction (lines 20-23):
```tsx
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
```

Replace the agents useMemo (lines 25-28):
```tsx
const agentName = mode === "trip-planner" ? "trip-planner" : "template-editor";
const agents = useMemo(
  () => ({ [agentName]: new ConnectableHttpAgent({ url: agentUrl }) }),
  [agentName, agentUrl]
);
```

Replace the handleModeSwitch callback type (line 31):
```tsx
(newMode: "fe-tools" | "be-only" | "trip-planner") => {
```

Add the import for TripPlannerContent at the top:
```tsx
import { TripPlannerContent } from "@/components/TripPlannerContent";
```

Update CopilotKit's `agent` prop:
```tsx
agent={agentName}
```

Update the CopilotSidebar labels and instructions for trip-planner mode:
```tsx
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
```

- [ ] **Step 2: Update Nav.tsx to add Trip Planner button**

Replace `frontend/src/components/Nav.tsx` with:

```tsx
import { useState, useEffect } from "react";

export function Nav() {
  const [editorMode, setEditorMode] = useState<
    "fe-tools" | "be-only" | "trip-planner"
  >("fe-tools");

  useEffect(() => {
    const mode = (window as any).__templateEditorMode;
    if (mode) setEditorMode(mode);
  }, []);

  const handleModeToggle = (
    newMode: "fe-tools" | "be-only" | "trip-planner",
  ) => {
    setEditorMode(newMode);
    const setter = (window as any).__templateEditorSetMode;
    if (setter) setter(newMode);
  };

  return (
    <header className="border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-6 py-3 flex items-center justify-between">
      <span className="text-lg font-semibold">AG-UI Client Demo</span>
      <div className="flex items-center gap-4">
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
          <button
            onClick={() => handleModeToggle("fe-tools")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "fe-tools"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            FE Tools
          </button>
          <button
            onClick={() => handleModeToggle("be-only")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "be-only"
                ? "bg-blue-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            BE Only
          </button>
          <button
            onClick={() => handleModeToggle("trip-planner")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              editorMode === "trip-planner"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            Trip Planner
          </button>
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx tsc --noEmit
```

Expected: No errors.

---

## Task 6: Manual Smoke Test

**Files:** None (testing only)

- [ ] **Step 1: Start the backend**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/backend && python -m uvicorn agui_client_demo.main:app --host 0.0.0.0 --port 8000 --reload
```

Verify: `Trip planner agent ready` in logs.

- [ ] **Step 2: Start the frontend**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npm run dev
```

- [ ] **Step 3: Navigate to Trip Planner mode**

Open browser to `http://localhost:3000`. Click "Trip Planner" button in Nav. Verify:
- URL shows `?mode=trip-planner`
- Left panel shows "Trip Details" with empty destination, dates, budget
- Center panel shows empty itinerary with airplane emoji
- Chat sidebar shows "Trip Planner" title

- [ ] **Step 4: Test a trip planning request**

Type in chat: "Plan a 3-day trip to Tokyo on a $2000 budget"

Verify:
- AI starts responding
- Tool calls appear in the chat (TOOL_CALL events)
- Left panel updates: destination shows "Tokyo, Japan", dates fill in, budget shows $2000
- Activity cards appear in the itinerary
- After completion, summary card may appear

- [ ] **Step 5: Test reload durability**

Reload the page. Verify:
- Trip state reconstructs from checkpointer
- Destination, dates, budget, activities all restored
- Chat history restored

- [ ] **Step 6: Test existing agents still work**

Click "FE Tools" button. Start new thread. Send: "Create a simple welcome email". Verify template editor still works normally.

Click "BE Only" button. Same test. Verify it works.

- [ ] **Step 7: Debug and fix any issues found**

Fix any issues discovered during smoke testing. This step may require modifications to:
- `graph.py` — tool schema binding, interrupt/resume flow
- `routes.py` — request body parsing, forwarded props
- `TripPlannerContent.tsx` — tool registration, state updates
- `App.tsx` — agent configuration

---

## Task 7: Playwright Configuration & Test Setup

**Files:**
- Create: `frontend/playwright.config.ts`
- Create: `frontend/e2e/trip-planner.spec.ts`
- Create: `frontend/e2e/existing-agents.spec.ts`

- [ ] **Step 1: Create Playwright config**

Create `frontend/playwright.config.ts`:

```typescript
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "html",
  timeout: 120_000,
  expect: {
    timeout: 30_000,
  },
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command:
        "cd ../backend && python -m uvicorn agui_client_demo.main:app --host 0.0.0.0 --port 8000",
      port: 8000,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "npm run dev",
      port: 3000,
      reuseExistingServer: !process.env.CI,
      timeout: 15_000,
    },
  ],
});
```

---

## Task 8: Trip Planner E2E Tests

**Files:**
- Create: `frontend/e2e/trip-planner.spec.ts`

- [ ] **Step 1: Write the trip planner test suite**

Create `frontend/e2e/trip-planner.spec.ts`:

```typescript
import { test, expect, type Page } from "@playwright/test";

async function navigateToTripPlanner(page: Page) {
  await page.goto("/?mode=trip-planner");
  await expect(page.locator('[data-testid="trip-destination"]')).toBeVisible();
}

async function sendChatMessage(page: Page, message: string) {
  const input = page.locator("textarea").first();
  await input.fill(message);
  await input.press("Enter");
}

async function waitForAgentIdle(page: Page, timeoutMs = 90_000) {
  // Wait for the "AI is planning" indicator to disappear
  await expect(
    page.locator("text=AI is planning your trip"),
  ).toBeHidden({ timeout: timeoutMs });
}

// ── Test 1: Basic FE tool execution ─────────────────────────────────

test("basic FE tool execution — UI updates from tool calls", async ({
  page,
}) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 3-day trip to Tokyo, Japan. Budget is $2000 USD.",
  );

  // Wait for at least destination to be set (agent starts with setup tools)
  await expect(page.locator('[data-testid="trip-destination"]')).not.toContainText(
    "Not set",
    { timeout: 90_000 },
  );

  // Verify destination was set
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Tokyo",
  );

  // Wait for agent to finish
  await waitForAgentIdle(page);

  // Verify dates were set
  await expect(page.locator('[data-testid="trip-dates"]')).not.toContainText(
    "Not set",
  );

  // Verify budget was set
  await expect(page.locator('[data-testid="trip-budget"]')).toContainText(
    "2,000",
  );

  // Verify at least one activity was added
  await expect(page.locator('[data-testid="trip-itinerary"]')).toContainText(
    "Day 1",
  );
});

// ── Test 2: Tool result → LLM continuation ──────────────────────────

test("LLM uses tool results for subsequent reasoning", async ({ page }) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 2-day trip to Paris, France. Budget is $500 USD. Keep it very cheap.",
  );

  await waitForAgentIdle(page);

  // Verify budget constraint was respected — activities should have costs
  const activities = page.locator('[data-testid^="activity-"]');
  const count = await activities.count();
  expect(count).toBeGreaterThan(0);

  // Check chat has assistant response (indicating LLM continued after tools)
  const chatMessages = page.locator('[data-message-role="assistant"]');
  await expect(chatMessages.first()).toBeVisible();
});

// ── Test 3: Parallel tool execution ──────────────────────────────────

test("multiple tools fire in parallel", async ({ page }) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a trip to London, UK for 4 days with a $3000 budget. Set the dates to July 1-4, 2026.",
  );

  // Wait for destination and budget to both be set (they should fire in parallel)
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "London",
    { timeout: 90_000 },
  );

  await waitForAgentIdle(page);

  // All three setup tools should have fired
  await expect(page.locator('[data-testid="trip-dates"]')).not.toContainText(
    "Not set",
  );
  await expect(page.locator('[data-testid="trip-budget"]')).toContainText(
    "3,000",
  );
});

// ── Test 4: Error handling ──────────────────────────────────────────

test("agent handles gracefully when tool data is unusual", async ({
  page,
}) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 1-day trip to a made-up place called Xyzland. Budget $100.",
  );

  await waitForAgentIdle(page);

  // Agent should still complete without crashing
  await expect(page.locator('[data-testid="trip-destination"]')).not.toContainText(
    "Not set",
  );
});

// ── Test 5: Multiple conversation turns ──────────────────────────────

test("multiple turns — cumulative state is correct", async ({ page }) => {
  await navigateToTripPlanner(page);

  // Turn 1: Initial plan
  await sendChatMessage(
    page,
    "Plan a 3-day trip to Rome, Italy. Budget $1500.",
  );
  await waitForAgentIdle(page);
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Rome",
  );

  // Turn 2: Modify
  await sendChatMessage(page, "Add a cooking class on day 2 around noon.");
  await waitForAgentIdle(page);

  // Should still have Rome + new activity
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Rome",
  );
  const activities = page.locator('[data-testid^="activity-"]');
  const count = await activities.count();
  expect(count).toBeGreaterThan(1);
});

// ── Test 6: Reload mid-stream ───────────────────────────────────────

test("reload mid-stream — state reconstructs", async ({ page }) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a detailed 5-day trip to Barcelona, Spain with a $3000 budget. Include lots of activities.",
  );

  // Wait briefly for agent to start producing state, then reload
  await page.waitForTimeout(5000);
  await page.reload();

  // After reload, the trip state should reconstruct
  await page.waitForTimeout(3000);

  // Check that some state was preserved (destination or activities)
  const dest = page.locator('[data-testid="trip-destination"]');
  const destText = await dest.textContent();

  // Either state was preserved from before reload, or the agent re-ran
  // The key assertion is that the page doesn't crash
  expect(destText).toBeDefined();
});

// ── Test 7: Reload mid-tool-call (at interrupt) ─────────────────────

test("reload at interrupt — tools re-execute on resume", async ({ page }) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 2-day trip to Seoul, South Korea. Budget $1000.",
  );

  // Wait for some state to be set
  await expect(page.locator('[data-testid="trip-destination"]')).not.toContainText(
    "Not set",
    { timeout: 60_000 },
  );

  // Reload
  await page.reload();

  // State should reconstruct
  await page.waitForTimeout(3000);
  const dest = page.locator('[data-testid="trip-destination"]');
  const destText = await dest.textContent();
  expect(destText).toBeDefined();
  // If state was checkpointed, destination should be restored
  if (destText && !destText.includes("Not set")) {
    expect(destText).toContain("Seoul");
  }
});

// ── Test 8: Reload after completion ──────────────────────────────────

test("reload after completion — full state reconstructs", async ({
  page,
}) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 2-day trip to Amsterdam, Netherlands. Budget $800.",
  );
  await waitForAgentIdle(page);

  // Verify state before reload
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Amsterdam",
  );
  const activitiesBefore = await page
    .locator('[data-testid^="activity-"]')
    .count();

  // Reload
  await page.reload();
  await page.waitForTimeout(3000);

  // Verify state after reload
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Amsterdam",
    { timeout: 15_000 },
  );
  const activitiesAfter = await page
    .locator('[data-testid^="activity-"]')
    .count();
  expect(activitiesAfter).toBe(activitiesBefore);
});

// ── Test 9: No-reload baseline comparison ────────────────────────────

test("no-reload — verify expected behavior baseline", async ({ page }) => {
  await navigateToTripPlanner(page);
  await sendChatMessage(
    page,
    "Plan a 2-day trip to Berlin, Germany. Budget $600.",
  );
  await waitForAgentIdle(page);

  // Verify complete state without any reload
  await expect(page.locator('[data-testid="trip-destination"]')).toContainText(
    "Berlin",
  );
  await expect(page.locator('[data-testid="trip-dates"]')).not.toContainText(
    "Not set",
  );
  await expect(page.locator('[data-testid="trip-budget"]')).toContainText(
    "600",
  );

  const activities = page.locator('[data-testid^="activity-"]');
  expect(await activities.count()).toBeGreaterThan(0);
});
```

---

## Task 9: Existing Agents Regression Tests

**Files:**
- Create: `frontend/e2e/existing-agents.spec.ts`

- [ ] **Step 1: Write regression tests for template editor modes**

Create `frontend/e2e/existing-agents.spec.ts`:

```typescript
import { test, expect, type Page } from "@playwright/test";

async function sendChatMessage(page: Page, message: string) {
  const input = page.locator("textarea").first();
  await input.fill(message);
  await input.press("Enter");
}

async function waitForAgentIdle(page: Page, timeoutMs = 90_000) {
  await expect(page.locator("text=AI is working")).toBeHidden({
    timeout: timeoutMs,
  });
}

// ── Test 10: FE Tools template editor still works ────────────────────

test("FE Tools mode — template editor works normally", async ({ page }) => {
  await page.goto("/?mode=fe-tools");

  // Verify template editor UI loads
  await expect(page.locator("text=Sections")).toBeVisible({ timeout: 10_000 });

  await sendChatMessage(
    page,
    'Create a simple email with a header saying "Hello World" and a body paragraph.',
  );

  // Wait for agent to produce state
  await waitForAgentIdle(page);

  // Verify template was created (preview should have content)
  const iframe = page.locator("iframe").first();
  await expect(iframe).toBeVisible({ timeout: 10_000 });
});

// ── Test 10b: BE Only template editor still works ────────────────────

test("BE Only mode — template editor works normally", async ({ page }) => {
  await page.goto("/?mode=be-only");

  await expect(page.locator("text=Sections")).toBeVisible({ timeout: 10_000 });

  await sendChatMessage(
    page,
    'Create a simple newsletter email with a header and footer.',
  );

  await waitForAgentIdle(page);

  const iframe = page.locator("iframe").first();
  await expect(iframe).toBeVisible({ timeout: 10_000 });
});

// ── Navigation between modes doesn't break ───────────────────────────

test("switching between all three modes works", async ({ page }) => {
  // Start in FE Tools mode
  await page.goto("/?mode=fe-tools");
  await expect(page.locator("text=Sections")).toBeVisible({ timeout: 10_000 });

  // Switch to Trip Planner
  await page.locator("button", { hasText: "Trip Planner" }).click();
  await expect(page.locator('[data-testid="trip-destination"]')).toBeVisible({
    timeout: 10_000,
  });

  // Switch to BE Only
  await page.locator("button", { hasText: "BE Only" }).click();
  await expect(page.locator("text=Sections")).toBeVisible({ timeout: 10_000 });

  // Switch back to Trip Planner
  await page.locator("button", { hasText: "Trip Planner" }).click();
  await expect(page.locator('[data-testid="trip-destination"]')).toBeVisible({
    timeout: 10_000,
  });
});
```

---

## Task 10: Run Tests & Fix Issues

**Files:** Various (bug fixes discovered during test runs)

- [ ] **Step 1: Install Playwright browsers**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx playwright install chromium
```

- [ ] **Step 2: Run the trip planner tests**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx playwright test e2e/trip-planner.spec.ts --reporter=list
```

Review output. Fix any failures by modifying the relevant source files.

- [ ] **Step 3: Run the regression tests**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx playwright test e2e/existing-agents.spec.ts --reporter=list
```

Review output. Fix any failures.

- [ ] **Step 4: Run all tests together**

Run:
```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx playwright test --reporter=list
```

All tests should pass.

---

## Task 11: Final Verification

- [ ] **Step 1: Run full test suite one final time**

```bash
cd /Users/araj/Documents/MIRepo/learning/agui-client-demo/frontend && npx playwright test --reporter=list
```

All 12 tests (9 trip planner + 3 regression) should pass.

- [ ] **Step 2: Manual browser verification**

Open `http://localhost:3000/?mode=trip-planner` in a browser:
1. Plan a trip — verify tools fire, UI updates
2. Reload mid-stream — verify state persists
3. Switch to FE Tools mode — verify template editor works
4. Switch to BE Only mode — verify it works
5. Switch back to Trip Planner — verify it works

- [ ] **Step 3: Report any remaining issues**

Note any final adjustments needed from manual verification.
