import { readFile } from "node:fs/promises";
import { z } from "zod";
import { checklist, features, lineNumber, phrase, splitLines, suite, uniqueItems } from "../shared/server.js";
import { documents, readDoc } from "../shared/workspace.js";

const { server, tool, start } = suite("project-context");
tool("get_project_brief", "Read the original bundled Campus Queue sample brief.", {}, async () => ({
  text: await readFile(new URL("../../samples/campus-queue/brief.md", import.meta.url), "utf8")
}));
tool("make_demo_checklist", "Turn planned demo features into a Markdown checklist.", { features }, ({ features }) => ({
  text: checklist(features),
  itemCount: uniqueItems(features).length
}));
tool("list_project_docs", "List approved project documents relative to the configured root.", {
  extension: z.enum(["md", "txt", "json", "mjs", ".md", ".txt", ".json", ".mjs"]).optional()
}, async ({ extension }) => {
  const suffix = extension ? (extension.startsWith(".") ? extension : "." + extension).toLowerCase() : undefined;
  const all = await documents();
  const files = suffix ? all.filter(file => file.toLowerCase().endsWith(suffix)) : all;
  return { files, count: files.length };
});
tool("read_project_doc", "Read an approved document. Use a path from list_project_docs.", {
  path: phrase, startLine: lineNumber.optional(), endLine: lineNumber.optional()
}, async ({ path, startLine, endLine }) => {
  const text = await readDoc(path);
  const lines = splitLines(text);
  if (startLine === undefined && endLine === undefined) return { path, text, lineCount: lines.length };
  const first = startLine ?? 1;
  const last = Math.min(endLine ?? lines.length, lines.length);
  if (first > last) throw Error("Choose a nonempty line range within the document.");
  return {
    path,
    startLine: first,
    endLine: last,
    lineCount: lines.length,
    truncated: endLine !== undefined && endLine > lines.length,
    text: lines.slice(first - 1, last).join("\n")
  };
});
tool("search_project_docs", "Find literal case-insensitive matches with one-based lines and excerpts.", {
  query: phrase, path: phrase.optional(), caseSensitive: z.boolean().default(false), limit: z.number().int().min(1).max(40).default(15)
}, async ({ query, path: target, limit, caseSensitive }) => {
  const needle = caseSensitive ? query : query.toLowerCase();
  const targets = target ? [target] : await documents();
  const matches = [];
  let total = 0;
  for (const path of targets) {
    const lines = splitLines(await readDoc(path));
    for (const [index, line] of lines.entries()) {
      const column = (caseSensitive ? line : line.toLowerCase()).indexOf(needle);
      if (column < 0) continue;
      total++;
      if (matches.length < limit) {
        matches.push({ path, line: index + 1, column: column + 1, excerpt: line.slice(Math.max(0, column - 60), column + query.length + 100) });
      }
    }
  }
  return { matches, total, truncated: total > matches.length, filesSearched: targets.length };
});
server.registerResource("project-brief", "devlaunch://project/brief", { mimeType: "text/markdown" },
  async uri => ({ contents: [{ uri: uri.href, text: await readDoc("brief.md") }] }));
await start();
