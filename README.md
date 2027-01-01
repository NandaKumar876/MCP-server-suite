## DevLaunch MCP

DevLaunch MCP gives coding assistants four local [Model Context Protocol](https://modelcontextprotocol.io/) servers for project review. An assistant can read a brief, inspect Git history, check rubric criteria against specific source lines, and draft release notes from commit summaries.

## Windows quick start

Use PowerShell with Node.js 22.7.5 or later, npm, and Git on your PATH. Run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run demo
```

The demo creates a fresh two-commit Campus Queue repository under `.demo/`, starts all four servers over stdio, and prints their results. After installation, it runs offline without API keys, external accounts, or a database.

## Example review

Campus Queue is a sample canteen application. The demo client reads its brief and rubric, compares the two fixture commits, and submits file paths and line numbers for the workbench to check.

| Criterion | Result | Evidence |
| --- | --- | --- |
| Wait estimate | Covered | The calculation uses two minutes per student. An assertion checks that three students give a six-minute wait. [Queue implementation](samples/campus-queue/queue.mjs#L5) |
| Staff update | Partial | An assertion checks the updated wait after a simulated staff action. The dashboard interaction still needs a test. [Staff update](samples/campus-queue/queue.mjs#L11) |
| Student validation | Missing | The sample contains no student walkthrough. [Implementation notes](samples/campus-queue/implementation.md) |

With 20 minutes available, the planner schedules the 15-minute dashboard check and defers the 30-minute student walkthrough. Release Studio uses these results to build a checklist and a 90-second demo outline.

## Architecture

Each server is an independent TypeScript process. The host discovers tools and passes results between servers. A shared package handles workspace validation and response formatting.

```mermaid
flowchart LR
  Host["Codex / Inspector / demo client"] -->|stdio| C["Project Context"]
  Host -->|stdio| G["Repo Insights"]
  Host -->|stdio| W["Hackathon Workbench"]
  Host -->|stdio| R["Release Studio"]
  C --> F["Approved workspace files"]
  G --> H["Local Git history"]
  W --> F
  R --> F
```

| Server | Responsibilities |
| --- | --- |
| Project Context | Lists, reads, and searches approved files. Search results include paths and line numbers. The workspace brief is also available as an MCP resource at `devlaunch://project/brief`. |
| Repo Insights | Reports the branch and changed paths, lists recent commits, and compares two local refs for per-file additions and deletions. |
| Hackathon Workbench | Reads the saved brief and rubric, checks submitted evidence, and plans outstanding work against a time budget. |
| Release Studio | Drafts checklists, timed scripts, Markdown release notes, and project summaries for review. The `release_review` prompt guides the handoff. |

Project Context also supports the original starter tools. `get_project_brief` returns the bundled sample brief, and `make_demo_checklist` accepts a feature list and returns a Markdown checklist.

## Review options

All tools advertise the MCP read-only hint. Existing calls can omit the new options. Use single-line strings for checklist features, gaps, script facts and steps, release headings and commit subjects. Evidence submissions and references reject unknown fields.

| Tool | Options and results |
| --- | --- |
| `list_project_docs` | Optional `extension` filter (`md`, `txt`, `json`, `mjs`, with or without a leading dot). Returns `files` and `count`. |
| `read_project_doc` | Set either or both of `startLine` and `endLine` for an inclusive one-based range. The end is clamped to the file. Results include `lineCount`, actual bounds, `truncated` when `endLine` exceeds the file, and LF separators. Omit both for the original text. |
| `search_project_docs` | Set `path` to search one approved file and `caseSensitive` to match case. A missing target produces an error. The default search ignores case and returns up to 15 matching lines with one-based `column` offsets. `total` counts all matches, `truncated` flags capped results, and `filesSearched` counts scanned files. |
| `get_repo_status` | Set `untracked` to `no`, `normal` (default), or `all` to hide, group, or expand untracked files. Results include `detached`, `clean`, `changedCount`, `stagedCount`, `unstagedCount`, and `untrackedCount`. Git inspection ignores system and global Git config, including global ignore rules. |
| `list_recent_commits` | Set `ref` to start history at a local revision such as `HEAD~1`. Results include the resolved `ref`, `count`, and per-commit `shortId`, `author`, and ISO 8601 `committedAt` timestamp. |
| `summarize_changes` | `totals` counts text lines added and deleted and reports `binaryFiles` separately; `fileCount`, `netLines`, and `isEmpty` summarize the diff. |
| `get_hackathon_brief` | Returns `path`, `text`, and `lineCount`. |
| `get_judging_rubric` | Returns `criteria`, `criterionCount`, `totalChecks`, and `totalMinutes`. |
| `assess_rubric_coverage` | `summary` counts covered, partial and missing criteria, reports `verifiedChecks` and `totalChecks`, and calculates `coveragePercent`. Top-level `weakestCriterion` and `totalGapMinutes` highlight remaining work. |
| `plan_build_tasks` | Task IDs use the original one-based check number within the criterion. `deferredReason` is `budget`, `dependency` or null for scheduled tasks. The plan includes `budgetMinutes`, `scheduledCount`, `deferredCount`, `scheduledMinutes`, `deferredMinutes`, `totalMinutes`, and `remaining`. |
| `draft_demo_script` | Set `durationSeconds` from 30 to 600 (default 90). Opening and closing each take one sixth of the total rounded down. Steps divide the remaining seconds. Returns `beatCount` and `wordCount`. |
| `draft_release_notes` | Returns `project`, `version`, `date`, and `commitCount` alongside the generated Markdown. |
| `draft_linkedin_post` | Returns `characterCount`, `featureCount`, `resultCount`, and `sourceCount` for its verified citations. |

## How the workbench evaluates evidence

Each check in the rubric specifies a source path, expected text, task, and estimate. To assess the wait estimate, call `assess_rubric_coverage` with these references:

```json
{
  "submissions": [
    {
      "id": "estimate",
      "references": [
        { "path": "queue.mjs", "line": 5 },
        { "path": "queue.mjs", "line": 8 }
      ]
    }
  ]
}
```

The workbench reads each cited file and compares the trimmed text at the given one-based line number with the expected text. A criterion is **covered** when every check matches, **partial** when some match, and **missing** when none match. The result includes every rubric criterion, including those omitted from the request. To run the sample assertions separately, use `node samples/campus-queue/queue.mjs`.

The planner processes outstanding checks in rubric order. Within a criterion, each outstanding check depends on the preceding one. A task is deferred if its prerequisite was deferred or its estimate exceeds the remaining time. Independent tasks can still use the remaining budget. [Sample rubric](samples/campus-queue/rubric.json)

## Live Codex demo

After building the project, run the following commands from the repository root. The fixture command returns the absolute path to a new Campus Queue checkout. Each registration supplies that workspace and the path to a compiled server.

```powershell
$suiteDir = (Get-Location).Path
$sampleRoot = (npm.cmd run --silent fixture).Trim()
$nodeExe = (Get-Command node).Source
codex mcp add devlaunch-context --env "DEVLAUNCH_ROOT=$sampleRoot" -- "$nodeExe" "$suiteDir/dist/context/index.js"
codex mcp add devlaunch-repo --env "DEVLAUNCH_ROOT=$sampleRoot" -- "$nodeExe" "$suiteDir/dist/repo/index.js"
codex mcp add devlaunch-workbench --env "DEVLAUNCH_ROOT=$sampleRoot" -- "$nodeExe" "$suiteDir/dist/workbench/index.js"
codex mcp add devlaunch-release --env "DEVLAUNCH_ROOT=$sampleRoot" -- "$nodeExe" "$suiteDir/dist/release/index.js"
codex mcp list
Set-Location -LiteralPath $sampleRoot
codex
```

Use this prompt in Codex:

> Review Campus Queue for submission. Read its project brief and judging rubric, inspect recent Git changes, tell me which criterion has the weakest evidence, and draft a 90-second demo that makes the best use of what is implemented.

To review another project, set `DEVLAUNCH_ROOT` to that project's absolute path when registering each server. Repo Insights expects a standalone checkout with a local `.git` directory. Workbench reads `brief.md` and `rubric.json` from the workspace root. [Codex MCP configuration](https://developers.openai.com/codex/mcp/)

## Inspect tools and resources

From the repository root, launch MCP Inspector against Project Context. The first invocation downloads the pinned Inspector and its compatible Node.js runtime into the npm cache.

```powershell
$sampleRoot = (npm.cmd run --silent fixture).Trim()
npx.cmd --yes --package=node@24.22.1 --package=@modelcontextprotocol/inspector@2.18.0 -- mcp-inspector -e "DEVLAUNCH_ROOT=$sampleRoot" node dist/context/index.js
```

1. Connect using the prefilled stdio command.
2. Open **Resources**, list the resources, and read `devlaunch://project/brief`.
3. Open **Tools** and call `search_project_docs` with the query `studentView`. Inspect the path and line number for the three-student assertion.

To list resources from the terminal, stop the Inspector with Ctrl+C and run this command in the same PowerShell session.

```powershell
npx.cmd --yes --package=node@24.22.1 --package=@modelcontextprotocol/inspector@2.18.0 -- mcp-inspector --cli -e "DEVLAUNCH_ROOT=$sampleRoot" node dist/context/index.js --method resources/list
```

## Verification and workspace limits

For CI, run `npm ci` followed by `npm run verify`. Verification builds the packages, runs the stdio protocol tests, and exercises the full demo. The tests cover discovery, resource and prompt access, malformed arguments, workspace escape attempts, and the evidence-to-script workflow. [Protocol tests](tests/protocol.test.mjs)

| Operation | Scope |
| --- | --- |
| Document reads | Regular `.md`, `.txt`, `.json`, and `.mjs` files up to 64 KiB under the configured root. Paths are checked against their canonical locations. Hidden entries, common credential filenames, dependencies, and common output directories are excluded. Use a workspace whose contents you intend to share with the host. |
| Document discovery and search | Up to 4,096 scanned entries, 256 documents, and 40 excerpts per literal search. |
| Git inspection | Read-only commands with explicit argument arrays, a five-second timeout, and a 128 KiB output limit per invocation. |

The suite uses the official MCP TypeScript SDK 1.32.2 and Zod. [SDK server guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/3b73021a0a2272c0c04c3917bcdb03398b3ec63f/docs/server.md) · [Server packages](packages) · [Demo client](scripts/demo.mjs)
