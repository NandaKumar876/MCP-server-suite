import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, symlink, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { createFixture, project } from "../scripts/fixture.mjs";
import { withServers, call } from "../scripts/client.mjs";
import { demo } from "../scripts/demo.mjs";

const parent = path.join(project, ".demo");
const root = await createFixture(parent);
test("Campus Queue prototype runs and both sample assertions pass", () => {
  const output = execFileSync(process.execPath, [path.join(root, "queue.mjs")], { encoding: "utf8" });
  assert.match(output, /6 minutes/);
  assert.match(output, /2 minutes/);
});
test("discovery, source boundaries, release handoff and legacy behavior", async t => {
  const outside = await mkdtemp(path.join(parent, "outside-"));
  await writeFile(path.join(outside, "outside.md"), "outside-only");
  await symlink(outside, path.join(root, "linked"), process.platform === "win32" ? "junction" : "dir");
  await mkdir(path.join(root, "node_modules"));
  for (const name of ["secret.json", ".env.md", "node_modules/data.md", "big.txt"]) {
    await writeFile(path.join(root, name), name === "big.txt" ? "x".repeat(65537) : "excluded");
  }
  await withServers(root, async ({ context, repo, workbench, release }) => {
    await t.test("tools, resource, prompt and starter compatibility", async () => {
      for (const [client, names] of [
        [context, ["get_project_brief","make_demo_checklist","list_project_docs","read_project_doc","search_project_docs"]],
        [repo, ["get_repo_status","list_recent_commits","summarize_changes"]],
        [workbench, ["get_hackathon_brief","get_judging_rubric","assess_rubric_coverage","plan_build_tasks"]],
        [release, ["make_demo_checklist","draft_demo_script","draft_release_notes","draft_linkedin_post"]]
      ]) assert.deepEqual((await client.listTools()).tools.map(t => t.name).sort(), names.sort());
      const uri = (await context.listResources()).resources[0].uri;
      assert.equal(uri, "devlaunch://project/brief");
      const resource = await context.readResource({ uri });
      const brief = await call(context, "read_project_doc", { path: "brief.md" });
      const normalize = s => s.replace(/\r\n/g, "\n");
      assert.equal(normalize((await call(context,"get_project_brief")).text), normalize(brief.text));
      assert.equal(resource.contents[0].text, brief.text);
      assert.equal((await call(context,"make_demo_checklist",{features:[" count "]})).text, "- [ ] Show count");
      const name = (await release.listPrompts()).prompts[0].name;
      assert.equal(name, "release_review");
      assert.match((await release.getPrompt({name})).messages[0].content.text, /weakest criterion/);
    });
    await t.test("approved documents, bounded queries, traversal and linked directories", async () => {
      const documents = await call(context,"list_project_docs");
      assert.deepEqual(documents.files, ["brief.md","implementation.md","queue.mjs","rubric.json"]);
      assert.equal(documents.count, documents.files.length);
      for (const file of ["../outside.md",path.join(outside,"outside.md"),"linked/outside.md",".env.md","secret.json","node_modules/data.md","big.txt","queue.mjs:stream"]) {
        await assert.rejects(call(context,"read_project_doc",{path:file}));
      }
      await assert.rejects(call(context,"search_project_docs",{query:"queue",limit:41}));
      await assert.rejects(call(repo,"list_recent_commits",{limit:"3"}));
      await assert.rejects(call(repo,"summarize_changes",{from:"--help",to:"HEAD"}));
      assert.ok((await call(repo,"get_repo_status")).changed.length > 0);
    });
    await t.test("unsupported citations receive zero credit and dependencies consume the budget", async () => {
      const submissions = [{id:"estimate", references:[{path:"queue.mjs",line:1},{path:"rubric.json",line:1}]}];
      const assessment = await call(workbench,"assess_rubric_coverage",{submissions});
      assert.ok(assessment.criteria.every(row => row.status === "missing"));
      const {tasks} = await call(workbench,"plan_build_tasks",{submissions,minutes:5});
      assert.deepEqual(tasks[1].dependsOn,[tasks[0].id]);
      assert.equal(tasks.filter(t => t.scheduled).length,1);
    });
    await t.test("Advertise read-only tools to MCP hosts", async () => {
      for (const client of [context, repo, workbench, release]) {
        assert.ok((await client.listTools()).tools.every(tool => tool.annotations?.readOnlyHint));
      }
    });
    await t.test("Support one-based line ranges for document reads", async () => {
      const args = { path: "queue.mjs", startLine: 5, endLine: 5 };
      const result = await call(context, "read_project_doc", args);
      assert.equal(result.text.trim(), "return { minutes: studentsAhead * 2 };");
      assert.equal(result.lineCount, 15);
      await assert.rejects(call(context, "read_project_doc", { ...args, endLine: 4 }));
    });
    await t.test("Allow case-sensitive literal searches", async () => {
      const query = "STUDENTVIEW";
      assert.ok((await call(context, "search_project_docs", { query })).matches.length);
      assert.deepEqual((await call(context, "search_project_docs", { query, caseSensitive: true })).matches, []);
    });
    await t.test("Report when more matching lines exist beyond the search limit", async () => {
      const args = { query: "studentView" };
      const all = await call(context, "search_project_docs", args);
      assert.equal((await call(context, "search_project_docs", { ...args, limit: 1 })).truncated, true);
      assert.equal((await call(context, "search_project_docs", { ...args, limit: all.matches.length })).truncated, false);
    });
    await t.test("Scope searches to a single approved document", async () => {
      const args = { query: "studentView", path: "queue.mjs" };
      const { matches } = await call(context, "search_project_docs", args);
      assert.ok(matches.length && matches.every(hit => hit.path === args.path));
      await assert.rejects(call(context, "search_project_docs", { ...args, path: "../outside.md" }));
    });
    await t.test("Include ISO committer timestamps in recent history", async () => {
      const { commits } = await call(repo, "list_recent_commits");
      assert.equal(commits.length, 2);
      assert.ok(commits.every(c => Date.parse(c.committedAt) === Date.parse("2025-01-01T12:00:00Z")));
    });
    await t.test("Allow browsing history from a validated local ref", async () => {
      const { commits } = await call(repo, "list_recent_commits", { ref: "HEAD~1" });
      assert.deepEqual(commits.map(c => c.subject), ["Define the canteen queue submission"]);
      await assert.rejects(call(repo, "list_recent_commits", { ref: "--help" }));
    });
    await t.test("Summarize binary files and text churn across a comparison", async () => {
      const diff = await call(repo, "summarize_changes", { from: "HEAD~1", to: "HEAD" });
      assert.deepEqual(diff.totals, { added: diff.files.reduce((n, f) => n + f.added, 0), deleted: 0, binaryFiles: 0 });
      const empty = await call(repo, "summarize_changes", { from: "HEAD", to: "HEAD" });
      assert.deepEqual(empty.totals, { added: 0, deleted: 0, binaryFiles: 0 });
    });
    await t.test("Offer tracked-only status and expand untracked directories on request", async () => {
      const tracked = await call(repo, "get_repo_status", { untracked: "no" });
      assert.deepEqual(tracked.changed, []);
      const all = await call(repo, "get_repo_status", { untracked: "all" });
      assert.ok(all.changed.some(file => file.path === "node_modules/data.md"));
    });
    await t.test("Isolate Git inspection from global user preferences", async () => {
      const status = await call(repo, "get_repo_status");
      assert.equal(status.branch, "main");
      assert.ok(status.changed.some(file => file.status === "??" && file.path === "big.txt"));
    });
    await t.test("Keep task IDs tied to original rubric check positions", async () => {
      const submissions = [{ id: "estimate", references: [{ path: "queue.mjs", line: 5 }] }];
      const { tasks } = await call(workbench, "plan_build_tasks", { submissions, minutes: 5 });
      assert.equal(tasks[0].id, "estimate-2");
      assert.deepEqual(tasks[0].dependsOn, []);
    });
    await t.test("Explain budget and dependency deferrals in task plans", async () => {
      const plan = minutes => call(workbench, "plan_build_tasks", { submissions: [], minutes });
      assert.deepEqual((await plan(0)).tasks.slice(0, 2).map(t => t.deferredReason), ["budget", "dependency"]);
      assert.equal((await plan(5)).tasks[0].deferredReason, null);
    });
    await t.test("Report scheduled and deferred effort alongside spare minutes", async () => {
      const plan = await call(workbench, "plan_build_tasks", { submissions: [], minutes: 12 });
      assert.equal(plan.scheduledMinutes, 10);
      assert.equal(plan.deferredMinutes, 55);
      assert.equal(plan.remaining, 2);
    });
    await t.test("Return criterion counts and verified check totals with assessments", async () => {
      const submissions = [{ id: "estimate", references: [{ path: "queue.mjs", line: 5 }] }];
      const { summary } = await call(workbench, "assess_rubric_coverage", { submissions });
      assert.deepEqual(summary, { covered: 0, partial: 1, missing: 2, verifiedChecks: 1, totalChecks: 5, coveragePercent: 20 });
    });
    await t.test("Reject misspelled fields in nested evidence submissions", async () => {
      const ref = { path: "queue.mjs", line: 5, offset: 3 };
      const submissions = [{ id: "estimate", references: [ref] }];
      await assert.rejects(call(workbench, "assess_rubric_coverage", { submissions }));
    });
    await t.test("Accept UTF-8 BOMs and identify malformed rubric JSON", async () => {
      const { criteria } = await call(workbench, "get_judging_rubric");
      const file = path.join(root, "rubric.json");
      const original = (await call(context, "read_project_doc", { path: "rubric.json" })).text;
      try {
        await writeFile(file, "\uFEFF" + original);
        assert.deepEqual((await call(workbench, "get_judging_rubric")).criteria, criteria);
        await writeFile(file, "{");
        await assert.rejects(call(workbench, "get_judging_rubric"), /Invalid JSON in rubric.json/);
      } finally {
        await writeFile(file, original);
      }
    });
    await t.test("Support adjustable demo durations with contiguous timed beats", async () => {
      const args = { project: "Queue", facts: ["Demo"], steps: ["A", "B", "C"], closing: "Done" };
      for (const durationSeconds of [30, 91, 600]) {
        const { beats } = await call(release, "draft_demo_script", { ...args, durationSeconds });
        assert.equal(beats.at(-1).end, durationSeconds);
        beats.forEach((beat, i) => {
          assert.equal(beat.start, beats[i - 1]?.end ?? 0);
          assert.ok(beat.end > beat.start);
        });
      assert.equal((await call(release, "draft_demo_script", { ...args, durationSeconds: 30 })).durationSeconds, 30);
      }
      await assert.rejects(call(release, "draft_demo_script", { ...args, durationSeconds: 29 }));
    });
    await t.test("Keep shared checklist features on one Markdown line", async () => {
      for (const client of [context, release]) {
        await assert.rejects(call(client, "make_demo_checklist", { features: ["one\n- [x] two"] }));
      }
    });
    await t.test("Preserve release heading and bullet boundaries in Markdown drafts", async () => {
      const args = { project: "Queue", version: "1", date: "2026-01-01", commits: ["First"] };
      await assert.rejects(call(release, "draft_release_notes", { ...args, project: "Queue\n# More" }));
      await assert.rejects(call(release, "draft_release_notes", { ...args, commits: ["First\r\n- Second"] }));
      await assert.rejects(call(release, "make_demo_checklist", { features: ["A"], gaps: ["B\nC"] }));
    });
    await t.test("Verify repeated release citations against one file snapshot per request", async () => {
      const file = path.join(root, "claims.md");
      const first = { path: "claims.md", line: 1, quote: "Demo" };
      const second = { ...first, line: 2, quote: "Count: 2" };
      const args = { project: "Queue", verifiedFeatures: [first], measuredResults: [second] };
      await writeFile(file, "Demo\nCount: 2");
      assert.deepEqual((await call(release, "draft_linkedin_post", args)).sources, [first, second]);
      await writeFile(file, "Demo\nCount: 3");
      await assert.rejects(call(release, "draft_linkedin_post", args), /claims.md:2/);
    });
    await t.test("release copy uses supplied commits and verified lines", async () => {
      const {commits} = await call(repo,"list_recent_commits",{limit:1});
      const notes = await call(release,"draft_release_notes",{project:"Campus Queue",version:"v1",date:"2025-01-01",commits:commits.map(c=>c.subject)});
      assert.ok(notes.text.includes(commits[0].subject));
      assert.equal(notes.commitCount, 1);
      assert.equal(notes.project, "Campus Queue");
      assert.equal(notes.version, "v1");
      assert.equal(notes.date, "2025-01-01");
      const ref = {path:"implementation.md",line:4,quote:"The estimate uses two minutes per student. This is a demo assumption."};
      const args = {project:"Campus Queue",verifiedFeatures:[ref],measuredResults:[]};
      const post = await call(release,"draft_linkedin_post",args);
      assert.ok(post.text.includes(ref.quote));
      assert.equal(post.sourceCount, 1);
      assert.equal(post.featureCount, 1);
      assert.equal(post.resultCount, 0);
      assert.equal(post.characterCount, post.text.length);
      await assert.rejects(call(release,"draft_linkedin_post",{...args,measuredResults:[{...ref,quote:"Saved 90 minutes"}]}));
    });
    await t.test("Filter project docs by extension and return checklist itemCount", async () => {
      const mdDocs = await call(context, "list_project_docs", { extension: "md" });
      assert.deepEqual(mdDocs.files, ["brief.md", "claims.md", "implementation.md"]);
      assert.equal(mdDocs.count, 3);
      const jsonDocs = await call(context, "list_project_docs", { extension: ".json" });
      assert.deepEqual(jsonDocs.files, ["rubric.json"]);
      const checklist = await call(context, "make_demo_checklist", { features: ["alpha", "alpha", "beta"] });
      assert.equal(checklist.itemCount, 2);
    });
    await t.test("Report clamped reads, exact search totals, and search columns", async () => {
      const clamped = await call(context, "read_project_doc", { path: "queue.mjs", startLine: 1, endLine: 999 });
      assert.equal(clamped.truncated, true);
      assert.equal(clamped.endLine, 15);
      const exact = await call(context, "read_project_doc", { path: "queue.mjs", startLine: 1, endLine: 15 });
      assert.equal(exact.truncated, false);
      const all = await call(context, "search_project_docs", { query: "studentView" });
      const limited = await call(context, "search_project_docs", { query: "studentView", limit: 1 });
      assert.equal(limited.truncated, true);
      assert.equal(limited.total, all.total);
      assert.equal(all.matches.length, all.total);
      assert.ok(all.matches.every(hit => Number.isInteger(hit.column) && hit.column >= 1));
      assert.equal(all.filesSearched, 5);
    });
    await t.test("Expose repo status breakdown, commit shortId, and diff netLines", async () => {
      const status = await call(repo, "get_repo_status");
      assert.equal(status.detached, false);
      assert.equal(status.changedCount, status.changed.length);
      assert.equal(status.stagedCount, 0);
      assert.equal(status.unstagedCount, 0);
      assert.equal(status.untrackedCount, status.changed.length);
      const history = await call(repo, "list_recent_commits", { limit: 1 });
      assert.equal(history.count, 1);
      assert.equal(history.commits[0].shortId, history.commits[0].id.slice(0, 8));
      assert.equal(history.ref, history.commits[0].id);
      const diff = await call(repo, "summarize_changes", { from: "HEAD~1", to: "HEAD" });
      assert.equal(diff.isEmpty, false);
      assert.equal(diff.netLines, diff.totals.added - diff.totals.deleted);
      const empty = await call(repo, "summarize_changes", { from: "HEAD", to: "HEAD" });
      assert.equal(empty.isEmpty, true);
      assert.equal(empty.netLines, 0);
    });
    await t.test("Expose workbench totals, weakestCriterion, and release script/checklist counts", async () => {
      const brief = await call(workbench, "get_hackathon_brief");
      assert.ok(Number.isInteger(brief.lineCount) && brief.lineCount > 0);
      const rubric = await call(workbench, "get_judging_rubric");
      assert.equal(rubric.criterionCount, rubric.criteria.length);
      assert.equal(rubric.totalChecks, 5);
      assert.equal(rubric.totalMinutes, 65);
      const coverage = await call(workbench, "assess_rubric_coverage", { submissions: [] });
      assert.deepEqual(coverage.weakestCriterion, { id: "estimate", title: rubric.criteria[0].title, status: "missing" });
      assert.equal(coverage.totalGapMinutes, 65);
      const plan = await call(workbench, "plan_build_tasks", { submissions: [], minutes: 12 });
      assert.equal(plan.budgetMinutes, 12);
      assert.equal(plan.scheduledCount, 2);
      assert.equal(plan.deferredCount, 3);
      assert.equal(plan.totalMinutes, 65);
      const checklist = await call(release, "make_demo_checklist", { features: ["A", "A", "B"], gaps: ["G1"] });
      assert.equal(checklist.featureCount, 2);
      assert.equal(checklist.gapCount, 1);
      assert.equal(checklist.totalItems, 3);
      const script = await call(release, "draft_demo_script", {
        project: "Queue", facts: ["One fact"], steps: ["Step one", "Step two"], closing: "Wrap up"
      });
      assert.equal(script.beatCount, 4);
      assert.ok(script.wordCount > 0);
    });
  });
});
test("a non-repository has actionable diagnostics", async () => {
  const directory = await mkdtemp(path.join(parent, "plain-"));
  await withServers(directory, async ({repo}) => {
    await assert.rejects(call(repo,"get_repo_status"),/root of a standalone Git checkout/);
  });
});
test("full demo links commit evidence to gaps, estimates and exactly 90 seconds", async () => {
  const snapshot = await createFixture(parent);
  const result = await demo(snapshot, () => {});
  assert.deepEqual(result.criteria.map(c=>c.status),["covered","partial","missing"]);
  assert.deepEqual(result.tasks.map(t=>t.scheduled),[true,false]);
  assert.match(result.checklist.text,/Deferred \(30 min\)/);
  assert.match(result.script.text,/Validate the flow with a student/);
  assert.equal(result.script.beats.reduce((sum,b)=>sum+b.end-b.start,0),90);
  assert.equal(result.diff.head,execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim());
});
