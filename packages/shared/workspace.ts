import { lstat, open, opendir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";

const configured = process.env.DEVLAUNCH_ROOT;
if (!configured || !path.isAbsolute(configured)) throw Error("Set DEVLAUNCH_ROOT to the absolute project directory.");
export const root = await realpath(configured);
if (!(await lstat(root)).isDirectory()) throw Error("DEVLAUNCH_ROOT must be a directory.");

const blocked = /^(node_modules|dist|build|out|target|coverage|vendor|generated|__pycache__|private|secrets?)$/i;
function approvedPart(name: string) {
  return /^[\w-][\w .-]*$/.test(name) && !/[. ]$/.test(name) &&
    !blocked.test(name) && !/(credential|secret|password|token|private[-_ ]?key|^id_(rsa|ed25519)|^service[-_]?account|\.min\.|^package-lock\.|^con(?:\.|$)|^(?:nul|aux|prn|com\d|lpt\d)(?:\.|$))/i.test(name);
}
const allowedFile = (name: string) => /\.(md|txt|json|mjs)$/i.test(name);
export const WORKSPACE_LIMITS = { maxBytes: 64 * 1024, maxFiles: 256, maxScanned: 4096 } as const;
const { maxBytes, maxFiles, maxScanned } = WORKSPACE_LIMITS;

async function checked(relative: string) {
  const parts = relative.split("/");
  if (!parts.every(approvedPart)) throw Error("Use an approved workspace-relative path with forward slashes.");
  const candidate = path.join(root, ...parts);
  const actual = await realpath(candidate);
  if (path.relative(candidate, actual) !== "") throw Error("Linked paths are excluded.");
  return actual;
}

export async function readDoc(relative: string) {
  if (!allowedFile(relative)) throw Error("Approved extensions are .md, .txt, .json and .mjs.");
  const candidate = await checked(relative);
  const expected = await lstat(candidate, { bigint: true });
  if (!expected.isFile() || expected.size > maxBytes) throw Error("Choose a regular file up to 64 KiB.");
  const file = await open(candidate, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await file.stat({ bigint: true });
    await checked(relative);
    if (stat.dev !== expected.dev || stat.ino !== expected.ino) throw Error("Document changed during open. Retry the read.");
    if (!stat.isFile() || stat.size > maxBytes) throw Error("Choose a regular file up to 64 KiB.");
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > maxBytes) throw Error("File exceeds 64 KiB.");
    return buffer.toString("utf8", 0, length);
  } finally { await file.close(); }
}

export async function documents() {
  const files: string[] = [];
  const directories = [""];
  let scanned = 0;
  while (directories.length) {
    const parent = directories.shift()!;
    const dir = await opendir(parent ? await checked(parent) : root);
    for await (const entry of dir) {
      if (++scanned > maxScanned) throw Error("Scan limit reached. Configure a smaller workspace.");
      if (!approvedPart(entry.name) || entry.isSymbolicLink()) continue;
      const relative = parent ? parent + "/" + entry.name : entry.name;
      if (entry.isDirectory()) directories.push(relative);
      else if (entry.isFile() && allowedFile(relative) && (await lstat(await checked(relative))).size <= maxBytes) {
        files.push(relative);
        if (files.length > maxFiles) throw Error("Document limit reached. Configure a smaller workspace.");
      }
    }
  }
  return files.sort();
}
