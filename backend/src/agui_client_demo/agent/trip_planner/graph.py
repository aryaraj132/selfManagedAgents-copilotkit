from __future__ import annotations

import json
import logging

from langchain_core.callbacks import dispatch_custom_event
from langchain_core.messages import AIMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, StateGraph
from langgraph.types import interrupt

from agui_client_demo.agent.trip_planner.state import TripPlannerState
from agui_client_demo.core.llm import DEFAULT_MODEL, get_llm

logger = logging.getLogger(__name__)


def _convert_tools_for_binding(tools: list[dict]) -> list[dict]:
    """Convert AG-UI tool dicts to OpenAI function calling format for bind_tools."""
    result = []
    for t in tools:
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

IMPORTANT: Call exactly ONE tool per response. Never call multiple \
tools in a single response — always wait for the result before \
calling the next tool. The tools execute on the user's browser \
and update the UI in real-time.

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


async def _async_agent(state: TripPlannerState, config) -> dict:
    fe_tools = state.get("tools", [])
    llm = get_llm(DEFAULT_MODEL)
    if fe_tools:
        tool_schemas = _convert_tools_for_binding(fe_tools)
        if tool_schemas:
            llm = llm.bind_tools(tool_schemas)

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


def _fe_tools(state: TripPlannerState, config) -> dict:
    """Interrupt the graph and wait for FE tool results.

    Emits ManuallyEmitToolCall events so CopilotKit sees TOOL_CALL_START/
    ARGS/END in the SSE stream, then calls interrupt() to pause execution.
    """
    messages = state.get("messages", [])
    last_msg = messages[-1]
    tool_calls = last_msg.tool_calls

    tool_call_data = [
        {"id": tc["id"], "name": tc["name"], "args": tc["args"]}
        for tc in tool_calls
    ]

    for tc in tool_calls:
        dispatch_custom_event(
            "manually_emit_tool_call",
            {
                "id": tc["id"],
                "name": tc["name"],
                "args": json.dumps(tc["args"]) if isinstance(tc["args"], dict) else tc["args"],
            },
            config=config,
        )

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
