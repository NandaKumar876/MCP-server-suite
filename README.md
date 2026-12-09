# DevLaunch MCP

Review a local project for submission, trace rubric decisions to source lines, and turn the gaps into a release handoff. The bundled Campus Queue prototype simulates the canteen wait changing from six minutes to two after a staff update.

## Run on Windows

Use PowerShell, Node.js 22.7.5+ (tested with 24.11.1), npm and Git on PATH. From the checkout:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run demo
```

The demo starts four child processes and ends them after the review. Each run creates a fresh two-commit checkout under `.demo/`. After dependency installation the demo runs offline, with no account, API key or database. For CI run `npm ci` followed by `npm run verify` to compile, run the protocol tests and replay the demo.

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

| Server | What to try |
| --- | --- |
| Project Context | List and search documents, read one by relative path, or discover the brief at `devlaunch://project/brief`. The starter's `get_project_brief` still reads its bundled sample, and its feature-only `make_demo_checklist` retains its Markdown format. |
| Repo Insights | Inspect the branch and status, read recent commit subjects, then compare two refs for per-file line counts. |
| Hackathon Workbench | Read the brief and rubric, submit evidence references, and allocate minutes to remaining checks. |
| Release Studio | Draft a checklist, timed script, Markdown release notes or a caption with source-checked quotations. Discover the `release_review` prompt for a guided handoff. |

## How coverage works

The project owner defines each criterion and its required checks in `rubric.json`. Each check pairs a workspace path and expected source line with a task and estimate. Submit references as in this example:

```json
{"submissions":[{"id":"estimate","references":[{"path":"queue.mjs","line":5},{"path":"queue.mjs","line":8}]}]}
```

The workbench reopens the approved file and compares the trimmed line at that one-based location to the rubric text. All checks matched means **covered**, some means **partial**, and zero means **missing**. Omitted criteria still appear. This measures documented evidence. A reviewer can run `node samples/campus-queue/queue.mjs` to verify the prototype assertions. The demo considers evidence in files changed between its two fixture commits. A host can also submit references from earlier work.

The plan follows criterion order in the saved rubric, then check order within each criterion. Each outstanding check depends on the preceding outstanding check in that criterion. A task is deferred when its estimate exceeds the remaining budget or its prerequisite was deferred. Independent later tasks can still fit. Campus Queue's 20-minute budget schedules a 15-minute dashboard check and defers the 30-minute student walkthrough.

## Live Codex demo

After building, run these commands from the suite directory. Absolute paths let Codex launch the servers from another directory. The fixture command prints its new workspace path.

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

> Review Campus Queue for submission. Read its project brief and judging rubric, inspect recent Git changes, tell me which criterion has the weakest evidence, and draft a 90-second demo that makes the best use of what is implemented.

For a personal project, set `DEVLAUNCH_ROOT` to its absolute path. Repo Insights expects a standalone checkout with a local `.git` directory. Workbench expects `brief.md` and a `rubric.json` following the sample's format. [Codex MCP registration](https://developers.openai.com/codex/mcp/)

## Inspect the protocol

From the suite directory, create a fixture and open Project Context in the optional Inspector. The first Inspector launch downloads the pinned Inspector and its compatible Node runtime into the npm cache.

```powershell
$sampleRoot = (npm.cmd run --silent fixture).Trim()
npx.cmd --yes --package=node@24.22.1 --package=@modelcontextprotocol/inspector@2.18.0 -- mcp-inspector -e "DEVLAUNCH_ROOT=$sampleRoot" node dist/context/index.js
```

1. Connect with the prefilled stdio command. Under **Resources**, list resources and read `devlaunch://project/brief`.
2. Under **Tools**, list tools and call `search_project_docs` with query `studentView`. Read the returned path and line for the three-student assertion.
3. To repeat discovery headlessly, run the following command in the same shell after stopping the UI with Ctrl+C.

```powershell
npx.cmd --yes --package=node@24.22.1 --package=@modelcontextprotocol/inspector@2.18.0 -- mcp-inspector --cli -e "DEVLAUNCH_ROOT=$sampleRoot" node dist/context/index.js --method resources/list
```

## Implementation and limits

- `packages/` contains four TypeScript entry points and shared path, schema and response helpers. The servers write MCP traffic to stdout. The human-readable demo transcript comes from the client. [Official server guide for pinned SDK 1.32.2](https://github.com/modelcontextprotocol/typescript-sdk/blob/3b73021a0a2272c0c04c3917bcdb03398b3ec63f/docs/server.md)
- Use a trusted, curated workspace. Document reads accept regular Markdown, text, JSON and MJS files up to 64 KiB. Canonical paths must match the requested workspace paths. Hidden entries, common credential names, dependencies and common output directories are excluded. Name filters cannot classify arbitrary sensitive prose.
- Discovery scans up to 4,096 entries and 256 documents. Literal search returns up to 40 excerpts. Git runs with explicit arguments, a five-second timeout and a 128 KiB output cap per invocation.
- [Campus Queue fixture](samples/campus-queue), [demo client](scripts/demo.mjs), [protocol tests](tests/protocol.test.mjs), [LinkedIn recording guide](LINKEDIN-DEMO.md).
