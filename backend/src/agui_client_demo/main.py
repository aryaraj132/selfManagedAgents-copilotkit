import logging
import os
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from langgraph.checkpoint.memory import MemorySaver

from ag_ui_langgraph import LangGraphAgent
from agui_client_demo.agent.template_editor.fe_tool_agent import build_fe_tool_agent
from agui_client_demo.agent.template_editor.be_only_agent import build_be_only_agent
from agui_client_demo.agent.template_editor.routes import router as template_editor_router
from agui_client_demo.agent.trip_planner.graph import build_trip_planner
from agui_client_demo.agent.trip_planner.routes import router as trip_planner_router
from agui_client_demo.core.pubsub import (
    InMemoryPubSubManager,
    RedisPubSubManager,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Build template editor agents (FE-tools + BE-only)
    # recursion_limit raised from default 25 to 100 because
    # create_react_agent loops agent→tools per tool call; building
    # a full email template can easily require 30-40+ steps.
    te_fe_checkpointer = MemorySaver()
    te_fe_graph = build_fe_tool_agent(checkpointer=te_fe_checkpointer)
    app.state.te_fe_graph = te_fe_graph
    app.state.te_fe_agent = LangGraphAgent(
        name="template-editor-fe", graph=te_fe_graph,
        config={"recursion_limit": 100},
    )
    logger.info("Template editor FE-tools agent ready")

    te_be_checkpointer = MemorySaver()
    te_be_graph = build_be_only_agent(checkpointer=te_be_checkpointer)
    app.state.te_be_graph = te_be_graph
    app.state.te_be_agent = LangGraphAgent(
        name="template-editor-be", graph=te_be_graph,
        config={"recursion_limit": 100},
    )
    logger.info("Template editor BE-only agent ready")

    # Build trip planner agent (FE-only tools with interrupt)
    tp_checkpointer = MemorySaver()
    tp_graph = build_trip_planner(checkpointer=tp_checkpointer)
    app.state.tp_graph = tp_graph
    app.state.tp_agent = LangGraphAgent(
        name="trip-planner", graph=tp_graph,
        config={"recursion_limit": 50},
    )
    logger.info("Trip planner agent ready")

    # Initialize Pub/Sub manager — try Redis, fall back to in-memory
    redis_url = os.environ.get("REDIS_URL", "redis://localhost:6379")
    logger.info("Connecting to Redis at %s", redis_url)
    try:
        pubsub = RedisPubSubManager(redis_url)
        await pubsub.ping()
        app.state.pubsub = pubsub
        logger.info("Redis Pub/Sub manager initialized")
    except Exception:
        logger.warning(
            "Redis unavailable — falling back to in-memory Pub/Sub. "
            "SSE streaming will work, but reconnection after page reload will not."
        )
        app.state.pubsub = InMemoryPubSubManager()

    yield

    # Cleanup
    try:
        await app.state.pubsub.close()
        logger.info("Pub/Sub connection closed")
    except Exception:
        logger.warning("Pub/Sub cleanup failed")


app = FastAPI(
    title="AG-UI Client Demo — Template Editor",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(template_editor_router)
app.include_router(trip_planner_router)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/info")
async def copilotkit_info_get():
    """Compatibility endpoint for CopilotKit runtime info probe (REST transport)."""
    return _copilotkit_info_response()


@app.post("/")
async def copilotkit_root_post():
    """Compatibility endpoint for CopilotKit single-endpoint transport."""
    return _copilotkit_info_response()


def _copilotkit_info_response():
    return {
        "version": "1.0.0",
        "agents": [
            {"name": "template-editor", "description": "Email template editor agent"},
            {"name": "trip-planner", "description": "Trip planner agent with FE-only tools"},
        ],
        "mode": "sse",
    }


if __name__ == "__main__":
    uvicorn.run(
        "agui_client_demo.main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
    )
