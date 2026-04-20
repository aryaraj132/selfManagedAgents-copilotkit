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


# -- Reconnect helpers ────────────────────────────────────────────────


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


# -- Main endpoint ────────────────────────────────────────────────────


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

    # -- Detect tool results from CopilotKit and convert to resume command --
    # CopilotKit sends the full conversation history. Only convert tool
    # results to resume when the conversation ends with tool results (i.e.
    # this is a resume from interrupt, not a new user message that happens
    # to follow a prior completed tool cycle).
    last_msg_role = messages[-1].get("role") if messages else None
    if not forwarded_props.get("command", {}).get("resume") and last_msg_role == "tool":
        last_tc_msg = None
        for m in reversed(messages):
            if m.get("role") == "assistant" and m.get("toolCalls"):
                last_tc_msg = m
                break

        if last_tc_msg:
            last_tc_ids = {
                tc.get("id", ""): tc.get("function", {}).get("name", "")
                for tc in last_tc_msg.get("toolCalls", [])
            }
            resume_results = []
            for m in messages:
                if m.get("role") != "tool":
                    continue
                tc_id = m.get("toolCallId", m.get("tool_call_id", ""))
                if tc_id not in last_tc_ids:
                    continue
                content = m.get("content", "")
                try:
                    result_data = json.loads(content) if isinstance(content, str) else content
                except (json.JSONDecodeError, TypeError):
                    result_data = content
                resume_results.append({
                    "tool_call_id": tc_id,
                    "tool_name": last_tc_ids[tc_id],
                    "result": result_data,
                })

            if resume_results:
                forwarded_props = {**forwarded_props, "command": {"resume": resume_results}}
                logger.info("Converted %d tool results to resume command", len(resume_results))

    if not query.strip() and not forwarded_props.get("command", {}).get("resume"):
        return await handle_checkpointer_connect(
            pubsub, graph, thread_id, run_id, RECONNECT_CONFIG
        )

    try:
        checkpoint_state = await graph.aget_state(
            {"configurable": {"thread_id": thread_id}}
        )
        if checkpoint_state and checkpoint_state.values and query.strip() and not forwarded_props.get("command", {}).get("resume"):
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
