import { useCallback, useEffect, useRef } from "react";
import {
  useCoAgent,
  useCopilotChat,
} from "@copilotkit/react-core";
import { Nav } from "@/components/Nav";
import { TemplateEditorCanvas } from "@/components/TemplateEditorCanvas";
import { TEMPLATE_COMPONENTS } from "@/lib/template-components";
import type { EmailTemplate, TemplateSection } from "@/lib/types";

// ── Helpers ──────────────────────────────────────────────────────────

function assembleHtmlClient(sections: TemplateSection[]): string {
  if (sections.length === 0) return "";
  const parts = sections.map((s) => {
    const id = s.id;
    const content = s.content || "";
    switch (s.type) {
      case "header":
        return `<tr><td id="${id}" style="background-color:#333;color:#fff;padding:20px;text-align:center;font-size:24px;font-family:Arial,sans-serif;">${content}</td></tr>`;
      case "image":
        return `<tr><td id="${id}" style="text-align:center;padding:0;"><img src="${content}" alt="" style="width:100%;max-width:600px;display:block;" /></td></tr>`;
      case "cta":
        return `<tr><td id="${id}" style="text-align:center;padding:30px;"><a href="#" style="background-color:#007bff;color:#fff;padding:14px 28px;text-decoration:none;border-radius:4px;font-family:Arial,sans-serif;font-size:16px;">${content}</a></td></tr>`;
      case "footer":
        return `<tr><td id="${id}" style="background-color:#f5f5f5;color:#999;padding:20px;text-align:center;font-size:12px;font-family:Arial,sans-serif;">${content}</td></tr>`;
      case "divider":
        return `<tr><td id="${id}" style="padding:10px 20px;"><hr style="border:none;border-top:1px solid #e0e0e0;margin:0;" /></td></tr>`;
      case "spacer":
        return `<tr><td id="${id}" style="padding:0;height:20px;line-height:20px;font-size:1px;">&nbsp;</td></tr>`;
      case "social_links":
        return `<tr><td id="${id}" style="text-align:center;padding:20px;font-family:Arial,sans-serif;font-size:14px;">${content}</td></tr>`;
      case "columns": {
        const cols = content.includes("|")
          ? content.split("|")
          : [content, content];
        return `<tr><td id="${id}" style="padding:20px;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" style="padding-right:10px;font-family:Arial,sans-serif;font-size:14px;vertical-align:top;">${cols[0]?.trim()}</td><td width="50%" style="padding-left:10px;font-family:Arial,sans-serif;font-size:14px;vertical-align:top;">${cols[1]?.trim() ?? ""}</td></tr></table></td></tr>`;
      }
      default: // body, text_block
        return `<tr><td id="${id}" style="padding:20px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;">${content}</td></tr>`;
    }
  });

  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:0;background:#f5f5f5;"><table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;"><tr><td align="center"><table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;max-width:600px;width:100%;">${parts.join("\n")}</table></td></tr></table></body></html>`;
}

// ── Page content (inside CopilotKit) ─────────────────────────────────

export function TemplateEditorContent({
  mode,
}: {
  mode: "fe-tools" | "be-only";
}) {
  const { state: template, setState: setTemplate } =
    useCoAgent<EmailTemplate>({ name: "template-editor" });

  const { isLoading } = useCopilotChat();

  const currentTemplate: EmailTemplate = template ?? {
    html: "",
    css: "",
    subject: "",
    preview_text: "",
    sections: [],
    version: 0,
  };

  // Mutable ref tracks latest template across batched tool call handlers.
  const templateRef = useRef<EmailTemplate>(currentTemplate);
  useEffect(() => {
    templateRef.current = currentTemplate;
  }, [currentTemplate]);

  const updateTemplate = useCallback(
    (updater: (prev: EmailTemplate) => EmailTemplate) => {
      const next = updater(templateRef.current);
      templateRef.current = next;
      setTemplate(next);
    },
    [setTemplate]
  );

  // ── Tool execution handled by backend ───────────────────────────────
  // Backend runs ALL_TOOLS (add_section, update_section, etc.) and emits
  // STATE_SNAPSHOT mid-execution via ManuallyEmitState. CopilotKit's
  // useCoAgent receives these snapshots → state updates → preview re-renders.
  // No FE tool handlers needed — backend is the single source of truth.

  // ── Drag-and-drop handlers (always local, no AI) ───────────────────

  const handleAddSection = useCallback(
    (type: string, position?: number) => {
      updateTemplate((prev) => {
        const defaults = TEMPLATE_COMPONENTS.find((c) => c.type === type);
        const sections = [...(prev.sections ?? [])];
        const newSection: TemplateSection = {
          id: `s${Date.now()}`,
          type,
          content: defaults?.defaultContent || "",
          styles: defaults?.defaultStyles ?? {},
        };
        if (position !== undefined && position >= 0) {
          sections.splice(position, 0, newSection);
        } else {
          sections.push(newSection);
        }
        const html = assembleHtmlClient(sections);
        return { ...prev, sections, html, version: (prev.version ?? 0) + 1 };
      });
    },
    [updateTemplate]
  );

  const handleRemoveSection = useCallback(
    (sectionId: string) => {
      updateTemplate((prev) => {
        const sections = (prev.sections ?? []).filter(
          (s) => s.id !== sectionId
        );
        const html = assembleHtmlClient(sections);
        return { ...prev, sections, html, version: (prev.version ?? 0) + 1 };
      });
    },
    [updateTemplate]
  );

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <Nav />
      <main className="flex-1 overflow-hidden">
        {isLoading && (
          <div className="px-4 py-1 bg-blue-50 dark:bg-blue-900/30 text-xs text-blue-600 dark:text-blue-300 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            AI is working...
          </div>
        )}
        <div className="h-full">
          <TemplateEditorCanvas
            template={currentTemplate}
            disabled={isLoading}
            onAddSection={handleAddSection}
            onRemoveSection={handleRemoveSection}
            onHtmlChange={(html) =>
              setTemplate({ ...currentTemplate, html })
            }
          />
        </div>
      </main>
    </div>
  );
}
