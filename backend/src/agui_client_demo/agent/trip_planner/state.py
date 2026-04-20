from __future__ import annotations

from typing import Annotated, TypedDict

from langgraph.graph.message import add_messages


def _last_trip(existing: dict | None, new: dict | None) -> dict | None:
    return new if new is not None else existing


def _last_tools(existing: list | None, new: list | None) -> list:
    return new if new is not None else (existing or [])


class TripPlannerState(TypedDict):
    messages: Annotated[list, add_messages]
    trip: Annotated[dict | None, _last_trip]
    tools: Annotated[list, _last_tools]
