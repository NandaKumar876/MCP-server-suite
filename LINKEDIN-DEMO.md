# Record DevLaunch MCP in 75 seconds

Frame the terminal so the source citations and time ranges fit on one line. Use the local client for a repeatable take. From the project directory, prepare once:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
Clear-Host
```

Start recording the terminal window, then run:

```powershell
node .\samples\campus-queue\queue.mjs
npm.cmd run demo
```

| Time | On screen | What to say |
| --- | --- | --- |
| 0–10 s | Run the prototype. Pause on six minutes and two minutes. | “Campus Queue is a fictional canteen project. A simulated staff update changes the wait estimate. Can I show a judge which parts I can actually back up?” |
| 10–25 s | Run the demo. Scroll to tool discovery, the brief and the two commit subjects. | “My local client starts four MCP servers. It reads the submission brief and checks what changed between these two commits.” |
| 25–45 s | Frame the three coverage rows and the cited lines in queue.mjs. | “The estimate has a calculation and an assertion. The staff update has a passing example, but its dashboard interaction still needs evidence. The weakest criterion is student validation.” |
| 45–60 s | Highlight the two checklist follow-ups. | “With twenty minutes available, I can schedule the fifteen-minute dashboard check. The student walkthrough needs thirty minutes, so it stays visible as deferred.” |
| 60–75 s | Show the 0–90 second outline, including the closing gap. | “The release server turns those results into a timed demo. I can follow a citation back to the source before I record or share anything.” |

## Draft caption

I built DevLaunch MCP to answer a question I hit before a hackathon demo: which claims can I back up on screen?

In this recording, four local TypeScript MCP servers review Campus Queue, a fictional canteen prototype. The client follows two Git commits to the queue calculation and its assertions. The review finds one covered criterion, one partial and one missing. With twenty minutes left, it schedules the dashboard check and carries the missing student walkthrough into the demo handoff.

I tested the workflow over stdio on Windows, including malformed requests and a directory junction outside the workspace. The bundled demo runs locally after installation. The final output is a checklist and a 90-second outline I can review.

#TypeScript #ModelContextProtocol #DeveloperTools
