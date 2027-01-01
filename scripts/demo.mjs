import path from "node:path";
import { pathToFileURL } from "node:url";
import { createFixture, project } from "./fixture.mjs";
import { withServers, call } from "./client.mjs";

export async function demo(root, print = console.log, { budgetMinutes = 20, durationSeconds = 90 } = {}) {
  return withServers(root, async clients => {
    const { context, repo, workbench, release } = clients;
    for (const [name, client] of Object.entries(clients)) {
      print(name + " → " + (await client.listTools()).tools.map(t => t.name).join(", "));
    }
    const brief = await call(workbench, "get_hackathon_brief");
    const rubric = await call(workbench, "get_judging_rubric");
    const { commits } = await call(repo, "list_recent_commits", { limit: 2 });
    const diff = await call(repo, "summarize_changes", { from: commits[1].id, to: commits[0].id });
    const status = await call(repo, "get_repo_status");
    print("\n" + brief.path + "\n" + brief.text.trim());
    print("\n" + status.branch + " · " + status.changed.length + " changed paths");
    for (const commit of commits) print(commit.shortId + " " + commit.subject);
    print("Text changes: +" + diff.totals.added + " / -" + diff.totals.deleted + " (" + diff.fileCount + " files, binary files: " + diff.totals.binaryFiles + ")");
    for (const file of diff.files) print(file.path + "  +" + file.added + " / -" + file.deleted);
    const submissions = [];
    for (const criterion of rubric.criteria) {
      const references = [];
      for (const check of criterion.checks) {
        if (!diff.files.some(file => file.path === check.path)) continue;
        const { matches } = await call(context, "search_project_docs", {
          path: check.path, query: check.quote, caseSensitive: true
        });
        for (const hit of matches) {
          references.push({ path: hit.path, line: hit.line });
        }
      }
      submissions.push({ id: criterion.id, references });
    }
    const { criteria, summary, weakestCriterion } = await call(workbench, "assess_rubric_coverage", { submissions });
    print("\nJudging evidence · " + rubric.path);
    print("Verified checks: " + summary.verifiedChecks + "/" + summary.totalChecks + " (" + summary.coveragePercent + "%)");
    for (const row of criteria) {
      print(row.status.toUpperCase() + "  " + row.title);
      for (const ref of row.evidence) print("  " + ref.path + ":" + ref.line + "  " + ref.excerpt);
      for (const gap of row.gaps) print("  Open: " + gap.task);
    }
    const { tasks, scheduledMinutes, deferredMinutes } = await call(workbench, "plan_build_tasks", { submissions, minutes: budgetMinutes });
    print("Scheduled: " + scheduledMinutes + " min. Deferred: " + deferredMinutes + " min.");
    const features = criteria.flatMap(c => c.evidence.map(e => e.path + ":" + e.line + " — " + e.check));
    const gaps = tasks.map(t => (t.scheduled ? "Next" : "Deferred") + " (" + t.minutes + " min) — " + t.task);
    const checklist = await call(release, "make_demo_checklist", { features, gaps });
    const nextTask = tasks.find(t => t.scheduled);
    const closing = weakestCriterion
      ? "Weakest evidence: " + weakestCriterion.title + ". The student walkthrough is still open. " +
        (nextTask ? "The scheduled follow-up is to " + nextTask.task.toLowerCase() + "." : "No follow-up fits in the current budget.")
      : "All rubric criteria have verified evidence.";
    const script = await call(release, "draft_demo_script", {
      project: brief.text.split(/\r?\n/)[0].replace(/^# /, ""),
      facts: [brief.text.split(/\r?\n/)[2]],
      steps: criteria.flatMap(c => c.evidence.map(e => e.check + ". Open " + e.path + ":" + e.line + " and show " + e.excerpt)),
      closing,
      durationSeconds
    });
    print("\n" + checklist.text + "\n\n" + script.text);
    return { criteria, tasks, checklist, script, diff };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await demo(await createFixture(path.join(project, ".demo")));
}
