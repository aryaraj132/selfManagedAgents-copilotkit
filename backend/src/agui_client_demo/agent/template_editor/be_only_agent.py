"""BE-only agent -- create_react_agent for BE-only mode.

Same tools as FE-tool agent. The difference is in EventAdapter config:
BE-only mode suppresses TOOL_CALL events. The frontend only sees the
final STATE_SNAPSHOT with the completed template.
"""

from langgraph.checkpoint.memory import MemorySaver
from langgraph.prebuilt import create_react_agent

from agui_client_demo.agent.template_editor.prompts import build_template_prompt
from agui_client_demo.agent.template_editor.state import TemplateEditorState
from agui_client_demo.agent.template_editor.tools import ALL_TOOLS
from agui_client_demo.core.llm import DEFAULT_MODEL, get_llm


def build_be_only_agent(checkpointer=None, model: str = DEFAULT_MODEL):
    llm = get_llm(model)
    return create_react_agent(
        model=llm,
        tools=ALL_TOOLS,
        state_schema=TemplateEditorState,
        prompt=lambda state: build_template_prompt(state, mode="be-only"),
        checkpointer=checkpointer or MemorySaver(),
    )
