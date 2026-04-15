"""FE-tool agent -- create_react_agent for FE-tools mode.

Uses ALL_TOOLS (same set as BE-only agent). The difference is in
EventAdapter config: FE-tools mode streams TOOL_CALL events to the
frontend, where useFrontendTool handlers execute them for live canvas
updates. BE-only mode suppresses TOOL_CALL events and the backend
executes everything.
"""

from langgraph.checkpoint.memory import MemorySaver
from langgraph.prebuilt import create_react_agent

from agui_client_demo.agent.template_editor.prompts import build_template_prompt
from agui_client_demo.agent.template_editor.state import TemplateEditorState
from agui_client_demo.agent.template_editor.tools import ALL_TOOLS
from agui_client_demo.core.llm import DEFAULT_MODEL, get_llm


def build_fe_tool_agent(checkpointer=None, model: str = DEFAULT_MODEL):
    llm = get_llm(model)
    return create_react_agent(
        model=llm,
        tools=ALL_TOOLS,
        state_schema=TemplateEditorState,
        prompt=lambda state: build_template_prompt(state, mode="fe-tools"),
        checkpointer=checkpointer or MemorySaver(),
    )
