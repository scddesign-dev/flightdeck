# Flightdeck

A live graph of your Claude Code agents, in your browser. See who spawned whom, what each agent is doing right now, its tool calls, the messages between agents, and what each one returned, as it happens.

![Flightdeck: agents spawning, tool calls, background tasks, zooming and panning](docs/flightdeck.gif)

- **Graph**: every agent is a card, laid out as a tree with at most three children to a column. Cards glide into place as agents come and go. A live agent pulses, the edge to it carries a moving current, and each spawn, message and returned answer sends a glowing pulse along its edge. Finished agents flash, linger for a few seconds, then fade off the graph. Scroll or use + and − to zoom, and drag to pan. Fit (Follow on by default) keeps the graph framed as it grows.
- **Tool calls**: each card shows the agent's latest tool calls as chips: blue while running, green when ok, red when failed.
- **Details**: click an agent for its prompt, model, effort, tokens and cost, tool calls, messages and output.
- **Background tasks**: the left pane lists backgrounded shell commands, Monitors and Workflows, and marks each one finished when its completion notification arrives, or killed by TaskStop.
- **Timeline, Transcript and Files**: a timeline of every agent and tool call, a filterable transcript, and a heatmap of the files read and edited.
- **Context**: the Timeline shows how full the session's context window is, and a small fill bar for each agent: green, amber from 70%, red from 85%. These are local readings; they make no model request.
- **Context tab**: the session's window as `/context` breaks it down: the grid, each category's tokens and share, and the heaviest memory files, MCP tools, custom agents, skills and system tools. It is estimated locally, as `/context` does, and refreshed when the window's fill changes; it makes no request. Click the Timeline's Context strip to open it.
- **Agents**: every agent in a table, running ones first, coloured by outcome (blue running, green succeeded, red failed or killed), with model, time, tokens, context fill and cost.
- **EKB tab**: when the session's folder is in an [EKB](https://github.com/scddesign/ekb) project and `ekb` is installed, an EKB tab shows the latest open handover with its next step, blockers and outstanding work; what waits for you (records to review, risks due for review, decisions tagged awaiting-owner, records left proposed); blocking test preconditions; and, each with the most serious first, the open security findings, open issues and technical debt (open, planned or in progress). Click a record, or press Enter on it, to see the whole record in a popup. The tab's count is the items waiting for you. It reads with EKB's own read-only functions every 30 seconds and writes nothing. Without EKB there is no tab.
- **Computer resources**: a panel over the graph shows this computer's CPU, memory, disk activity and network traffic, each with a graph of the last minute, as Task Manager shows them. **PC: on/off** hides it. Disk, network and CPU speed need Windows in English; elsewhere, or while a busy computer keeps those counters waiting, it shows CPU and memory.
- **Every session**: one page serves every session on the machine, and you pick one from the Session list.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install flightdeck --marketplace scddesign-dev/flightdeck
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin install flightdeck --marketplace scddesign-dev/flightdeck
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `scddesign-dev/flightdeck`, then Add plugin.

**Requires Node.js 18 or later on your PATH.** The page is served by a small Node server with no dependencies.

## Updating

Claude Code does not update plugins from this marketplace on its own until you turn that on: run `/plugin`, open the Marketplaces tab, select `flightdeck` and turn on auto-update. To update now instead:

```
claude plugin update flightdeck@flightdeck
```

Then run `/reload-plugins`, or start a new session. On its next turn the session ends a Flightdeck server that runs another version and, if a page was open, starts the new one; reload the page to get the new page code. A server from 0.5.0 or earlier does not say which version it runs: end its `node` process (the one running `flightdeck-server.js`) by hand once, then run `/flightdeck`.

## Use

An interactive session (terminal, desktop app or editor) opens the view on its first turn, once, unless a Flightdeck page is already open. Close the page and it stays closed until you run:

```
/flightdeck
```

`claude -p` runs, SDK runs and hosted sessions never open a browser.

## How it works

- The plugin's hooks record agents, tool calls, messages and background tasks, and write each session's snapshot to `live/<session id>.json` in the plugin's data folder, at most once every 300 ms.
- `server/flightdeck-server.js` serves the page on http://127.0.0.1:4123/ and pushes each snapshot to it over server-sent events. It starts detached the first time it is needed, serves every session, and exits after an hour with no page open.
- Everything stays on your machine: the server listens on 127.0.0.1 only. Snapshots hold your prompts, tool arguments and agent outputs. They are deleted after a week untouched.

Run the server by hand: `node server/flightdeck-server.js 4123 <snapshot folder>`.

## What it runs, and where your data goes

- **Programs it starts**: the plugin's own `node server/flightdeck-server.js`, started detached. On Windows that is `powershell.exe Start-Process`; on macOS and Linux it is `sh -c 'nohup node …'`. When a session loads the plugin and finds a Flightdeck server running another version's script, it ends that server by the process id the server reports: `taskkill /PID <pid> /F` on Windows, `kill <pid>` elsewhere. To open the page in your default browser it runs `rundll32.exe url.dll,FileProtocolHandler <url>` on Windows and WSL, `open <url>` on macOS, or `xdg-open <url>` on Linux. On Windows, while a page is open, the server also runs `typeperf.exe` (part of Windows) to read the CPU, disk and network counters. For the EKB tab it runs `node server/ekb-read.mjs` in the session's folder, which loads the installed `ekb` package's read functions. It installs nothing, downloads nothing and runs no package launcher.
- **What it reads**: your session's agents, prompts, tool calls with their arguments, messages between agents, agent outputs, model names and token and cost figures, as Claude Code reports them to the plugin's hooks.
  The server also reads this computer's CPU, memory, disk and network use, with disk and network adapter names. Those readings go only to the open page: the last minute is held in memory and never written to disk.
- **Where that goes**: into JSON files in the plugin's data folder on your machine, and to the page in your browser through the local server. That server listens on 127.0.0.1 only. Nothing is sent to any other machine or service.
- **How long it is kept**: the server deletes a session's snapshot a week after it last changed. Uninstalling the plugin leaves its data folder until Claude Code removes it.
- **Settings**: it changes no Claude Code settings or permissions.

## Limits

- Port 4123 is fixed.
- The network row shows only the busiest adapter. A disk or adapter added while a page is open appears after every Flightdeck page is closed and one is opened again.
- A background task started by a subagent reports to that agent, not to the session. Such a task shows as "ended" once its agent ends, with no outcome.
- Per-agent cost is the session total's change between model requests. Two agents finishing at the same instant can swap a few cents; the total is exact.

## License

MIT
