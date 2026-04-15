"""Dynamic system prompts for template editor agents.

Injects current template sections into the system prompt so the LLM
knows which sections exist and can use update_section instead of
blindly adding duplicates via add_section.
"""

from __future__ import annotations

import logging

from langchain_core.messages import SystemMessage

logger = logging.getLogger(__name__)


_BASE_PROMPT = """\
You are an expert email template editor. Help users create and modify \
professional HTML email templates by calling tools.

## CRITICAL RULE
You MUST call exactly ONE tool at a time. NEVER call multiple tools \
in the same response. Wait for each tool result before calling the next. \
This is required because each tool updates shared state.

## Available section types
header, body, footer, cta, image, divider, spacer, social_links, \
text_block, columns.

## Workflow
1. Use add_section to build the template piece by piece — ONE call per response.
2. Use update_section to modify existing sections.
3. Use update_metadata to set subject and preview_text.
4. Use finalize_html to rebuild the full HTML after changes.
5. Optionally use analyze_template or quality_check for reviews.
"""

_FE_TOOLS_SUFFIX = """\
Each tool call updates the template in real-time on the user's screen. \
Be methodical — add sections one at a time so the user sees progress.

If the user already has sections (from drag-and-drop), work with what \
exists. Use update_section to improve existing content rather than \
removing and re-adding.\
"""

_BE_ONLY_SUFFIX = """\
Build the complete template by calling all necessary tools. The user \
will see the final result once you are done. Be thorough — set subject, \
preview text, and build a complete professional email.

If the user already has sections (from drag-and-drop), work with what \
exists. Use update_section to improve existing content.\
"""


def build_template_prompt(state: dict, *, mode: str = "fe-tools") -> list:
    """Build dynamic system prompt with current section awareness.

    Called by create_react_agent on every LLM invocation. Receives
    the full graph state and returns [SystemMessage, ...messages].
    """
    prompt_text = _BASE_PROMPT
    prompt_text += _FE_TOOLS_SUFFIX if mode == "fe-tools" else _BE_ONLY_SUFFIX

    logger.info(
        "build_template_prompt called: mode=%s, state keys=%s",
        mode, list(state.keys()) if isinstance(state, dict) else type(state),
    )

    template = state.get("template")
    logger.info(
        "build_template_prompt: template type=%s, has sections=%s, section count=%s",
        type(template).__name__ if template else "None",
        bool(template and isinstance(template, dict) and template.get("sections")),
        len(template.get("sections", [])) if isinstance(template, dict) else "N/A",
    )
    if template and isinstance(template, dict):
        sections = template.get("sections", [])
        if sections:
            lines = []
            for s in sections:
                sid = s.get("id", "?")
                stype = s.get("type", "unknown")
                content = s.get("content", "")
                preview = (content[:80] + "...") if len(content) > 80 else content
                lines.append(f'  - id="{sid}" type={stype}: {preview}')

            prompt_text += f"""

## Current template sections (already in the template)
The user's template currently has these sections:
{chr(10).join(lines)}

IMPORTANT: These sections already exist. To modify them, use update_section \
with the exact section id shown above. Do NOT add new sections that duplicate \
existing ones. Only use add_section for genuinely new sections that don't \
already exist in the template."""

        subject = template.get("subject", "")
        preview_text = template.get("preview_text", "")
        if subject or preview_text:
            prompt_text += f"""

## Current metadata
- Subject: {subject or '(not set)'}
- Preview text: {preview_text or '(not set)'}"""

    messages = state.get("messages", [])
    return [SystemMessage(content=prompt_text)] + list(messages)
