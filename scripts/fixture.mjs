import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const project = fileURLToPath(new URL("../", import.meta.url));
export async function createFixture(parent) {
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, "campus-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith("GIT_")));
  Object.assign(env, {
    GIT_AUTHOR_NAME: "Campus Queue", GIT_COMMITTER_NAME: "Campus Queue",
    GIT_AUTHOR_EMAIL: "demo@example.invalid", GIT_COMMITTER_EMAIL: "demo@example.invalid",
    GIT_AUTHOR_DATE: "2025-01-01T12:00:00Z", GIT_COMMITTER_DATE: "2025-01-01T12:00:00Z",
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null"
  });
  const git = (...args) => execFileSync("git", ["-c", "core.autocrlf=false", ...args], {
    cwd: root, env, timeout: 5000, windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]
  });
  git("init", "--template=", "--object-format=sha1", "-b", "main");
  async function snapshot(names, subject) {
    for (const name of names) {
      const source = await readFile(path.join(project, "samples/campus-queue", name), "utf8");
      await writeFile(path.join(root, name), source.replace(/\r\n/g, "\n"));
    }
    git("add", "--", ...names);
    git("commit", "-m", subject);
  }
  await snapshot(["brief.md", "rubric.json"], "Define the canteen queue submission");
  await snapshot(["queue.mjs", "implementation.md"], "Demonstrate wait estimates after a staff update");
  return root;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  console.log(await createFixture(path.join(project, ".demo")));
}
