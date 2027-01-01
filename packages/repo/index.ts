import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { realpath, lstat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { suite } from "../shared/server.js";
import { root } from "../shared/workspace.js";

const execute = promisify(execFile);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("GIT_")));
async function git(args: string[]) {
  const gitDir = path.join(root, ".git");
  if (!(await lstat(gitDir).catch(() => undefined))?.isDirectory() || path.relative(gitDir, await realpath(gitDir))) {
    throw Error("Set DEVLAUNCH_ROOT to the root of a standalone Git checkout containing a .git directory.");
  }
  try {
    const result = await execute("git", ["--no-optional-locks", "--no-pager", "--git-dir", gitDir, "--work-tree", root,
      "-c", "core.fsmonitor=false", ...args], {
      cwd: root, env: { ...env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null", LC_ALL: "C" },
      timeout: 5000, maxBuffer: 128 * 1024, windowsHide: true, encoding: "utf8"
    });
    return result.stdout;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw Error("Install Git and add git to PATH.");
    throw Error("Git could not complete the read. Check the refs and repository, or narrow the comparison (5 s / 128 KiB limit).");
  }
}

const { tool, start } = suite("repo-insights");
tool("get_repo_status", "Read the current branch and porcelain status codes for changed paths.", {
  untracked: z.enum(["no", "normal", "all"]).default("normal")
}, async ({ untracked }) => {
  const data = await git(["status", "--untracked-files=" + untracked, "--porcelain=v1", "-z", "--branch", "--no-renames", "--ignore-submodules=all"]);
  const [header, ...records] = data.split("\0");
  const branch = header.replace(/^## /, "").split("...")[0];
  const changed = records.filter(Boolean).map(row => ({ status: row.slice(0, 2), path: row.slice(3) }));
  let stagedCount = 0, unstagedCount = 0, untrackedCount = 0;
  for (const entry of changed) {
    if (entry.status === "??") untrackedCount++;
    else {
      if (entry.status[0] !== " ") stagedCount++;
      if (entry.status[1] !== " ") unstagedCount++;
    }
  }
  return {
    branch,
    detached: branch.startsWith("HEAD (no branch)"),
    clean: changed.length === 0,
    changedCount: changed.length,
    stagedCount,
    unstagedCount,
    untrackedCount,
    changed
  };
});
const ref = z.string().max(150).regex(/^[a-zA-Z0-9][a-zA-Z0-9_./-]*(?:[~^]\d*)?$/);
tool("list_recent_commits", "Read up to 30 recent commit IDs, authors and subjects.", {
  limit: z.number().int().min(1).max(30).default(5), ref: ref.optional()
}, async ({ limit, ref }) => {
  const revision = ref ? await resolveRef(ref) : "HEAD";
  const fields = (await git(["log", "-z", "--format=%H%x00%an%x00%s%x00%cI", "-n", String(limit), revision, "--"])).split("\0");
  const commits = [];
  for (let i = 0; i + 3 < fields.length; i += 4) {
    commits.push({ id: fields[i], shortId: fields[i].slice(0, 8), author: fields[i + 1], subject: fields[i + 2], committedAt: fields[i + 3] });
  }
  return { ref: revision, count: commits.length, commits };
});
async function resolveRef(input: string) {
  return (await git(["rev-parse", "--verify", "--end-of-options", input + "^{commit}"])).trim();
}
tool("summarize_changes", "Compare two local commit refs and report per-file added and deleted line counts. Binary counts are null.", {
  from: ref, to: ref
}, async ({ from, to }) => {
  const base = await resolveRef(from), head = await resolveRef(to);
  const data = await git(["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all", "--no-renames", "--numstat", "-z", base, head, "--"]);
  const files = data.split("\0").filter(Boolean).map(row => {
    const [added, deleted, ...name] = row.split("\t");
    return { path: name.join("\t"), added: added === "-" ? null : Number(added), deleted: deleted === "-" ? null : Number(deleted) };
  });
  const totals = { added: 0, deleted: 0, binaryFiles: 0 };
  for (const file of files) {
    if (file.added === null || file.deleted === null) totals.binaryFiles++;
    else {
      totals.added += file.added;
      totals.deleted += file.deleted;
    }
  }
  return { base, head, files, totals, fileCount: files.length, netLines: totals.added - totals.deleted, isEmpty: files.length === 0 };
});
await start();
