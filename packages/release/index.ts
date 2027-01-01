import { z } from "zod";
import { checklist, features, lineNumber, phrase, singleLine, splitLines, suite, uniqueItems } from "../shared/server.js";
import { readDoc } from "../shared/workspace.js";

const { server, tool, start } = suite("release-studio");
const lines = z.array(singleLine).max(12);
tool("make_demo_checklist", "Format demo features followed by ordered rubric follow-ups.", {
  features, gaps: lines.default([])
}, ({ features, gaps }) => {
  const featureCount = uniqueItems(features).length;
  const gapCount = gaps.length;
  return {
    featureCount,
    gapCount,
    totalItems: featureCount + gapCount,
    text: [checklist(features), ...gaps.map(gap => "- [ ] Follow up: " + gap)].join("\n")
  };
});
tool("draft_demo_script", "Timebox supplied facts and on-screen steps into a timed outline (90 seconds by default).", {
  project: phrase, facts: lines.min(1).max(3), steps: lines.min(1).max(6), closing: phrase,
  durationSeconds: z.number().int().min(30).max(600).default(90)
}, ({ project, facts, steps, closing, durationSeconds }) => {
  const bookend = Math.floor(durationSeconds / 6);
  const middle = durationSeconds - 2 * bookend;
  const boundary = (i: number) => bookend + Math.floor(middle * i / steps.length);
  const beats = [{ start: 0, end: bookend, text: project + ". " + facts.join(" ") }];
  steps.forEach((text, i) => beats.push({ start: boundary(i), end: boundary(i + 1), text }));
  beats.push({ start: durationSeconds - bookend, end: durationSeconds, text: closing });
  const text = beats.map(b => b.start + "–" + b.end + "s  " + b.text).join("\n");
  const wordCount = beats.reduce((sum, b) => sum + b.text.trim().split(/\s+/).filter(Boolean).length, 0);
  return { durationSeconds, beatCount: beats.length, wordCount, beats, text };
});
tool("draft_release_notes", "Create Markdown from release metadata and supplied commit subjects.", {
  project: singleLine, version: singleLine, date: z.iso.date(), commits: lines.min(1)
}, ({ project, version, date, commits }) => ({
  project,
  version,
  date,
  commitCount: commits.length,
  text: "# " + project + " " + version + "\n\n" + date + "\n\n" + commits.map(c => "- " + c).join("\n")
}));
const citation = z.object({ path: phrase, line: lineNumber, quote: phrase });
tool("draft_linkedin_post", "Quote verified feature and measurement lines from the project for a draft caption. Supply exact text and one-based source lines.", {
  project: phrase, verifiedFeatures: z.array(citation).min(1).max(5), measuredResults: z.array(citation).max(5)
}, async ({ project, verifiedFeatures, measuredResults }) => {
  const sources = [...verifiedFeatures, ...measuredResults];
  const snapshots = new Map<string, string[]>();
  for (const ref of sources) {
    if (!snapshots.has(ref.path)) snapshots.set(ref.path, splitLines(await readDoc(ref.path)));
    const line = snapshots.get(ref.path)![ref.line - 1]?.trim();
    if (line !== ref.quote) throw Error("Citation mismatch at " + ref.path + ":" + ref.line);
  }
  const paragraphs = ["A look at " + project + ".", ...verifiedFeatures.map(r => r.quote)];
  if (measuredResults.length) paragraphs.push("Recorded results\n" + measuredResults.map(r => r.quote).join("\n"));
  const text = paragraphs.join("\n\n");
  return {
    text,
    characterCount: text.length,
    featureCount: verifiedFeatures.length,
    resultCount: measuredResults.length,
    sources,
    sourceCount: sources.length
  };
});
server.registerPrompt("release_review", { description: "Guide a source-backed submission and release review." }, () => ({
  messages: [{ role: "user", content: { type: "text", text: "Read the brief and rubric. Inspect Git changes. Cite file paths and lines for each check, assess coverage, identify the weakest criterion, and timebox follow-ups. Draft a 90-second script and release notes for review." } }]
}));
await start();
