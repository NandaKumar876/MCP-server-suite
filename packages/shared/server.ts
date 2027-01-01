import "./workspace.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

export const phrase = z.string().trim().min(1).max(300);
export const singleLine = phrase.regex(/^[^\r\n\u2028\u2029]+$/, "Use a single line.");
export const lineNumber = z.number().int().positive();
export const features = z.array(singleLine.max(100)).min(1).max(10);
export const splitLines = (text: string) => text.split(/\r?\n/);
export const uniqueItems = (items: string[]) => [...new Set(items)];
export const checklist = (items: string[]) => uniqueItems(items).map(item => "- [ ] Show " + item).join("\n");

export function suite(name: string) {
  const server = new McpServer({ name, version: "1.0.0" }, { maxToolInputElements: 4096 });
  function tool<S extends z.ZodRawShape>(name: string, description: string, shape: S,
    run: (args: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>> | Record<string, unknown>) {
    const schema = z.strictObject(shape);
    server.registerTool(name, {
      description, inputSchema: schema, annotations: { readOnlyHint: true }
    }, async (args: unknown) => {
      const data = await run(schema.parse(args));
      return { structuredContent: data, content: [{ type: "text", text: typeof data.text === "string" ? data.text : JSON.stringify(data, null, 2) }] };
    });
  }
  return { server, tool, start: () => server.connect(new StdioServerTransport()) };
}
