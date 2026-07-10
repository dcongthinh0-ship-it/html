export class PromptTemplateManager {
  render(template: string, variables: Record<string, unknown>) {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(variables[key] ?? ""));
  }
}
