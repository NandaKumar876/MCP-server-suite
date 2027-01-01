import { z } from "zod";
import { lineNumber, phrase, splitLines, suite } from "../shared/server.js";
import { readDoc } from "../shared/workspace.js";

const check = z.object({ label: phrase, path: phrase, quote: phrase, minutes: z.number().int().min(1).max(480) });
const rubricSchema = z.array(z.object({ id: phrase, title: phrase, checks: z.array(check).min(1).max(12) })).min(1).max(30);
async function rubric() {
  const source = await readDoc("rubric.json");
  let parsed: unknown;
  try { parsed = JSON.parse(source.replace(/^\uFEFF/, "")); }
  catch { throw Error("Invalid JSON in rubric.json. Check the file syntax."); }
  const criteria = rubricSchema.parse(parsed);
  if (new Set(criteria.map(c => c.id)).size !== criteria.length) throw Error("Rubric criterion IDs must be unique.");
  for (const criterion of criteria) {
    const labels = criterion.checks.map(check => check.label);
    if (new Set(labels).size !== labels.length) throw Error("Rubric check labels must be unique within each criterion.");
  }
  return criteria;
}
const reference = z.strictObject({ path: phrase, line: lineNumber });
const submissions = z.array(z.strictObject({ id: phrase, references: z.array(reference).max(40) })).max(30);
async function assess(input: z.infer<typeof submissions>) {
  const criteria = await rubric();
  if (input.some(row => !criteria.some(c => c.id === row.id))) throw Error("Unknown criterion ID. Read get_judging_rubric.");
  const cache = new Map<string, string[]>();
  const rows = [];
  for (const criterion of criteria) {
    const references = input.filter(row => row.id === criterion.id).flatMap(row => row.references);
    const evidence = [], gaps = [];
    for (const [index, item] of criterion.checks.entries()) {
      let supported = false;
      for (const ref of references.filter(r => r.path === item.path)) {
        if (!cache.has(ref.path)) {
          try { cache.set(ref.path, splitLines(await readDoc(ref.path))); }
          catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            cache.set(ref.path, []);
          }
        }
        const excerpt = cache.get(ref.path)![ref.line - 1]?.trim();
        if (excerpt !== item.quote) continue;
        evidence.push({ check: item.label, ...ref, excerpt });
        supported = true;
        break;
      }
      if (!supported) gaps.push({ checkNumber: index + 1, task: item.label, minutes: item.minutes });
    }
    rows.push({ id: criterion.id, title: criterion.title, status: gaps.length === 0 ? "covered" : evidence.length ? "partial" : "missing", evidence, gaps });
  }
  return rows;
}
const { tool, start } = suite("hackathon-workbench");
tool("get_hackathon_brief", "Read the workspace's saved brief.md.", {}, async () => {
  const text = await readDoc("brief.md");
  return { path: "brief.md", text, lineCount: splitLines(text).length };
});
tool("get_judging_rubric", "Read criteria, expected source lines and effort estimates.", {}, async () => {
  const criteria = await rubric();
  let totalChecks = 0, totalMinutes = 0;
  for (const criterion of criteria) {
    totalChecks += criterion.checks.length;
    for (const item of criterion.checks) totalMinutes += item.minutes;
  }
  return { path: "rubric.json", criteria, criterionCount: criteria.length, totalChecks, totalMinutes };
});
tool("assess_rubric_coverage", "Check submitted one-based lines against each criterion's required path and exact trimmed text.", { submissions }, async args => {
  const criteria = await assess(args.submissions);
  const summary = { covered: 0, partial: 0, missing: 0, verifiedChecks: 0, totalChecks: 0 };
  let totalGapMinutes = 0;
  for (const row of criteria) {
    if (row.status === "covered") summary.covered++;
    else if (row.status === "partial") summary.partial++;
    else summary.missing++;
    summary.verifiedChecks += row.evidence.length;
    summary.totalChecks += row.evidence.length + row.gaps.length;
    for (const gap of row.gaps) totalGapMinutes += gap.minutes;
  }
  const missingRow = criteria.find(row => row.status === "missing") ?? criteria.find(row => row.status === "partial");
  const weakestCriterion = missingRow ? { id: missingRow.id, title: missingRow.title, status: missingRow.status } : null;
  return {
    criteria,
    summary: { ...summary, coveragePercent: summary.totalChecks ? Math.round(summary.verifiedChecks / summary.totalChecks * 100) : 0 },
    weakestCriterion,
    totalGapMinutes
  };
});
tool("plan_build_tasks", "Recheck evidence and schedule rubric gaps in rubric order within a minute budget. Checks within each criterion build on earlier checks.", {
  submissions, minutes: z.number().int().min(0).max(1440)
}, async args => {
  let remaining = args.minutes;
  const tasks = [];
  for (const row of await assess(args.submissions)) {
    let previous = "", blocked = false;
    for (const gap of row.gaps) {
      const id = row.id + "-" + gap.checkNumber;
      const deferredReason = blocked ? "dependency" : gap.minutes > remaining ? "budget" : null;
      const fits = deferredReason === null;
      tasks.push({ id, criterion: row.id, ...gap, priority: gap.minutes <= 15 ? "quick-win" : "deep-work", dependsOn: previous ? [previous] : [], scheduled: fits, deferredReason });
      if (fits) remaining -= gap.minutes;
      else blocked = true;
      previous = id;
    }
  }
  const scheduledMinutes = args.minutes - remaining;
  const scheduledCount = tasks.filter(t => t.scheduled).length;
  const deferredCount = tasks.length - scheduledCount;
  const deferredMinutes = tasks.reduce((sum, t) => sum + (t.scheduled ? 0 : t.minutes), 0);
  return {
    tasks,
    budgetMinutes: args.minutes,
    remaining,
    scheduledCount,
    deferredCount,
    scheduledMinutes,
    deferredMinutes,
    totalMinutes: scheduledMinutes + deferredMinutes
  };
});
await start();
