import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { project } from "./fixture.mjs";

export const servers = ["context", "repo", "workbench", "release"];
export async function withServers(root, run) {
  const clients = {};
  try {
    for (const name of servers) {
      const client = new Client({ name: "devlaunch-review", version: "1.0.0" });
      clients[name] = client;
      await client.connect(new StdioClientTransport({
        command: process.execPath, args: [path.join(project, "dist", name, "index.js")],
        env: { DEVLAUNCH_ROOT: root }
      }));
    }
    return await run(clients);
  } finally { await Promise.all(Object.values(clients).map(client => client.close())); }
}
export async function call(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw Error(name + ": " + result.content[0].text);
  return result.structuredContent;
}
