export interface TemplateSection {
  id: string;
  type: string;
  content: string;
  styles?: Record<string, string>;
}

export interface EmailTemplate {
  html: string;
  css: string;
  subject: string;
  preview_text: string;
  sections: TemplateSection[];
  version: number;
}
