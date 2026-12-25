# Changelog

## 1.5.0 (2026-12-24)

### Added

- `reasoning_start_session` returns `recent_sessions`: up to 3 sessions of the
  same chat (`same_chat: true`, listed first) or the same project, whether or
  not they were saved as memory, each with its conclusion or latest step.
  Empty sessions and sessions already represented in `related_memories` are
  left out. The field is omitted when there is nothing to show.
- `get_usage_guide` returns `current_chat_sessions` in the same shape, so a
  subagent can see the parent agent's session without opening one. The text
  response carries them after the guide. "Same chat" means opened by the same
  server process; it is off when the server runs from `/` or the home
  directory.
- `GUIDELINES.md` v10, the server instructions and the installable agent
  snippet: subagents are read-only. They open no session, log no steps, and save or flag no memory;
  they read the parent's session when they need context and return their
  findings. The parent logs a step and passes its `session_id` before
  delegating, and records what matters.

### Changed

- A git worktree now counts as its main repository, so work in a worktree
  recalls the project's memories and is saved under the project. Memories and
  sessions already stored under a worktree path are not rewritten; they stay
  reachable through `memory_search` and `reasoning_find`.

No migration, and no change to tool inputs.

Design: [1.5.0 session context](docs/design/2026-12-24-spec-v1.5.0-session-context.md).

## 1.4.1 (2026-11-16)

### Fixed

- Auto-recall no longer gives unknown-project (`NULL` workspace) memories
  the same eligibility threshold as home memories when the session's
  workspace is known. Non-preference memories from unknown or other
  projects must match at least `max(2, ceil(0.75 * N))` of the distinct
  title terms. A one-term title cannot recall those memories; a two-term
  title requires both terms. Strong unknown-project matches remain eligible.
- Home memories and cross-project preferences keep the base floor. When
  the session workspace is unknown, all memories keep the existing base
  floor. Candidate priorities, score weights, manual search/get, tool
  contracts and stored data are unchanged; no migration is required.
- Added threshold-boundary and compatibility regressions, including
  recorded recalled ids, stale/unsafe feedback and FTS failure handling.
- Synchronized the lockfile's root package version with the release version
  without changing dependency versions. `GUIDELINES.md` remains v9.

Design: [1.4.1 unknown-workspace recall](docs/design/2026-11-16-spec-v1.4.1-unknown-workspace-recall.md).

## 1.4.0 (2026-10-06)

Theme: a smaller tool surface — 12 tools that were unused or never exploited removed, one retrieval tool added, recalled memories recorded per session. Design: [`docs/design/2026-10-06-spec-v1.4.0-tool-surface-reduction.md`](docs/design/2026-10-06-spec-v1.4.0-tool-surface-reduction.md).

### Breaking

- Removed 12 tools: `memory_save`, `memory_list`, `memory_delete`,
  `memory_usage_report`, `memory_adoption_report`, `memory_agent_scorecard`,
  `reasoning_get_trace`, `reasoning_list_sessions`, `reasoning_search_steps`,
  `reasoning_list_milestones`, `reasoning_get_session_outline`,
  `reasoning_mark_step`. Eleven had 0 calls over the `GUIDELINES.md` v7 window
  (2026-08-07 → 2026-10-04, 49 sessions); `reasoning_mark_step` was called but
  its data was never read.
- Breaking change shipped as a minor release: pin
  `@nhatnguyen9317/memory-mcp-server@1.3.3` to stay on the old tool surface.
  A 1.3.x server sharing a database that 1.4.0 has migrated fails on
  `reasoning_mark_step`, `reasoning_list_milestones`,
  `reasoning_get_session_outline`, and on `reasoning_search_steps` with
  `mark_type` (the `reasoning_step_marks` table is gone); the other tools keep
  working.
- **Data deleted on upgrade:** migration `0007` drops `reasoning_step_marks`.
  Back up `~/.memory-mcp-server/memory.db` first if you want to keep it.
- Migration notes: create memories with
  `reasoning_complete_session(save_as_memory=true)`; correct them with
  `memory_update`; flag wrong ones with
  `memory_record_usage_feedback(usefulness='stale')`; read telemetry with SQL
  on `tool_usage_events`; find or read past sessions with `reasoning_find`.
  Re-run `npx @nhatnguyen9317/memory-mcp-server install-agents` to refresh the
  installed agent snippet.

### Added

- `reasoning_find`: find past sessions by query (titles and conclusions by
  word prefix, step text by full-text search) or read one session's full
  trace.
- Recalled memory ids are recorded per session (migration `0008`); the
  recall used-rate query is in `docs/architecture.md`.
- Auto-recall snippets show the part of the memory that matched the title
  when it lies beyond the first 160 characters.
- `reasoning_find` results include each session's `workspace`, and empty
  sessions (no steps, and no conclusion or only the auto-abandoned
  placeholder) rank last; the placeholder conclusion is ignored when matching.

### Changed

- `GUIDELINES.md` v9 (`2026-10-06.v9`): trace checkpoints and the three trace
  questions, pending-conclusion handling, first-sentence rule, stale triggers,
  defaults for type and importance; shorter (6,525 vs 8,787 characters).
- Trimmed `memory_update` / `memory_search` descriptions.
- A memory flagged stale or unsafe returns to auto-recall once it is
  corrected with `memory_update`.
- `tools/list`: 27,484 → 16,223 characters (9 tools, was 20);
  `memory_update` + `memory_search`: 3,283 → 2,772.

## 1.3.3 (2026-10-05)

Theme: recall that respects project identity — fixes `reasoning_start_session` recalling other projects' memories, stale memories, and near-zero-relevance memories from the same project — and brings `memory_search` onto the same blended ranking, so multi-term searches stop returning nothing. Design: [`docs/design/2026-10-05-spec-recall-workspace-identity.md`](docs/design/2026-10-05-spec-recall-workspace-identity.md), [`docs/design/2026-08-07-spec-zero-mem-inspired-recall.md`](docs/design/2026-08-07-spec-zero-mem-inspired-recall.md) §2 Option A′.

### Added

- Optional `workspace` input on `reasoning_start_session` and `memory_save`; `reasoning_start_session` returns the resolved `workspace` and a `workspace_warning` when it is unknown.
- Migration `0006_workspace_identity`: `reasoning_sessions.workspace`; legacy `memories.workspace` values of `/` and the home directory are set to NULL (unknown).
- Recall eval base (WI-11): a labelled fixture (`src/__tests__/fixtures/recall-eval-cases.ts`) and suite (`src/__tests__/recall-eval.test.ts`) that drive the real `reasoning_start_session` and `memory_search` tools to lock auto-recall and search ranking behavior.

### Changed

- `getWorkspace` treats `/`, the home directory and empty as unknown instead of as a project.
- Auto-recall: other projects' non-preference memories need a near-complete title match; `preference` memories bypass that gate; one blended score (coverage 0.45, BM25 0.20, workspace 0.30, recency 0.05) replaces the lexicographic comparator; memories reported `stale`/`unsafe_to_use` are excluded; generic title words (fix, bug, update, …) no longer count as matches.
- **Behavior change:** `memory_search` matches with OR instead of implicit AND, with the same coverage floor as auto-recall (3+ distinct terms need at least 2 matches; fewer need 1; punctuation-only tokens such as `-` are ignored). Results are ranked by the blended score shared with auto-recall (coverage 0.45, BM25 0.20, recency 0.05, no workspace term), computed in SQL so `limit`/`offset` pagination is stable (ties break on importance, `updated_at`, then id). `RECALL_WEIGHTS` and `RECALL_RECENCY_DAYS` moved to `src/constants.ts`. Compatibility: multi-term queries that previously returned nothing because one term was absent now return partial matches, ranked below full matches.
- **Behavior change:** the "serendipity lifeline" is removed — when nothing is relevant, `related_memories` is `[]`.
- `GUIDELINES.md` `2026-07-18.v7` → `2026-10-05.v8`: agents are told to pass `workspace`, and an empty `related_memories` is described as normal.

## 1.3.2 (2026-07-18)

Theme: guide-contract alignment — `GUIDELINES.md`, tool descriptions, and server instructions now match what the code actually does, locked in by a new docs-consistency test; conflict-check and step-marking guidance tightened from soft suggestions into concrete triggers after live-store telemetry showed near-zero adoption.

### Added

- **Server-level `instructions`**: `runServer()` now passes an `instructions` string to the `McpServer` constructor (`src/server.ts`) summarizing the core reasoning/memory loop (start session → log steps → complete with conclusion/`used_memory_ids`; `save_as_memory` is opt-in; never store secrets), so MCP clients that surface server instructions show this guidance without an extra tool call.
- **`src/__tests__/docs-consistency.test.ts`**: locks two invariants against drift — every registered tool name must appear in `GUIDELINES.md`, and the guide must not contradict specific schema contracts (`memory_mode='never'` requires `not_saved_reason`; the `session_id` vs `step_id` distinction between `reasoning_add_step`/`reasoning_complete_session` and `reasoning_mark_step`).

### Changed

- **`GUIDELINES.md` bumped `2026-07-12.v5` → `2026-07-17.v6` → `2026-07-18.v7`**. v6: added trivial-vs-multi-step examples, clarified that `open_sessions` belonging to other agents/runs should be left alone, documented the `thought`/`action`/`observation` step fields, made `conclusion` required even when abandoning a session, clarified `memory_record_usage_feedback`'s five usefulness values and its no-session use case, added `memory_type`/`memory_importance` selection guidance, documented `get_usage_guide` in the Tool Reference, and clarified the `MEMORY_TELEMETRY` env var's scope. v7 (this release): live-store telemetry showed the conflict-check and mark-step guidance were soft suggestions that never fired even though their preconditions occurred in most sessions — both are now concrete, explicit steps (an IF/THEN conflict check on `related_memories`, and a listed set of trigger conditions for `reasoning_mark_step`) instead of vague "when it seems useful" phrasing.
- **Tool description clarity pass** (`src/schemas/memory.ts`, `src/tools/memory.ts`, `src/tools/reasoning.ts`): `memory_save` documents that it returns the created id; `memory_search`/`memory_list` document their filters and pagination; `memory_update` documents partial-update semantics and the append/remove/patch fields; `memory_delete` warns it is a hard, unrecoverable delete; `memory_record_usage_feedback` documents its five usefulness values; tag guidance reworded to "topics, not workspace or project names."
- `src/__tests__/reasoning-audit-tools.test.ts`: `guide_version`/`guidance_version` assertions synced to `2026-07-18.v7`.

### Notes

- Live-store telemetry (`MEMORY_TELEMETRY=on`) showed the manual memory CRUD surface (`memory_save`/`search`/`list`/`delete`) and the entire reasoning audit tier (`reasoning_get_trace`/`list_sessions`/`search_steps`/`list_milestones`/`get_session_outline`/`mark_step`) at zero real-world calls, while the automatic recall → save → feedback pipeline shows a 63% memory reuse rate. Recorded as an owner monitoring decision in `docs/design/2026-07-12-spec-v1.3.5-recall-refinements.md` §8.1 (removed 2026-10-06; superseded by the 1.4.0 spec): keep observing with the tightened guide; remove the affected tools in a future release if usage stays near zero.

## 1.3.1 (2026-07-14)

Theme: contributor documentation catches up with the code, plus a one-command way to teach an agent to use this MCP.

### Added

- **Contributor architecture docs**: `docs/architecture.md` (layering, module map, data flow, storage model) and `docs/roadmap.md` (shipped/planned release index) — previously only user-facing docs (`README.md`, `GUIDELINES.md`) existed for this repo. `docs/architecture.md`'s `Version:` line is now locked to `package.json`'s version by a new test, `src/__tests__/architecture-doc-version.test.ts`. `AGENTS.md`/`CLAUDE.md` gained Docs Conventions, Release Process, and Version-Sync Conventions sections formalizing where new docs go and what must stay in sync on every release.
- **`pre-merge-review` skill** (`.claude/skills/pre-merge-review/`): a structured build/test + docs/version-sync check to run before merging a branch.
- **`install-agents` CLI subcommand**: after installing the package, `npx @nhatnguyen9317/memory-mcp-server install-agents` writes the README's "Memory MCP Server" agent-guidance snippet into a user's global `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`, idempotently (safe to re-run, backs up the existing file to `<path>.bak` first). For users who haven't installed the package yet, `scripts/install-agent-snippet.sh` does the same thing via `curl -fsSL <url> | bash`, no local Node install required first.

### Changed

- Design specs and implementation plans moved into a single `docs/design/` and `docs/plans/` hierarchy (previously split across `docs/plan-improvement-performance/` and `docs/superpowers/` with inconsistent naming); one previously-untracked spec is now committed. No content changes, links preserved.

## 1.3.0 (2026-07-11)

Theme: recall that stays right as the store grows — relevance ranking, provenance, and an always-on learning signal.

### Added

- **Workspace-aware recall**: memories are stamped with the workspace they were saved from (`MEMORY_WORKSPACE`, defaulting to the server's working directory — which is the project folder under Claude Code/Codex), and auto-recall softly prefers the current workspace: same workspace > unknown/legacy > other workspaces, applied *after* text relevance so strong cross-project matches still win. Migration `0005_memory_workspace` adds the column non-destructively; existing rows rank as neutral. No configuration required.
- **Recall quality floor**: for titles with 3+ significant words, auto-recall now requires candidates to match at least 2 of them — one-common-word junk ("fix", "service") no longer fills the slots. When nothing clears the floor, recall returns at most one best-effort match instead of three, cutting input-token noise where it hurt most. Short 1–2 word titles behave as before; `memory_search` is unchanged.
- **Provenance on auto-recall**: memories that were persisted from a reasoning session now carry a `source` field (`{session_id, session_title, created_at}`) in `related_memories`, turning a recalled sentence into a conclusion with an origin — pass `source.session_id` to `reasoning_get_trace` to replay how it was reached. Manually saved memories are unchanged (no `source` field).
- **Cold-start nudge**: while the memory store is completely empty, `reasoning_start_session` adds one sentence to its text response suggesting `save_as_memory=true` at completion. It disappears forever after the first memory is saved — zero noise for existing stores.
- README "What it feels like": a two-scene text walkthrough of save-then-auto-recall with provenance. (An animated GIF/asciinema recording of the same scenario is planned but deferred — it needs a human-recorded terminal session.)

### Changed

- **Recall and search are now relevance-ranked** (BM25): both auto-recall (`related_memories` on `reasoning_start_session`) and `memory_search` order results by FTS5 text-match quality first, with `importance` and `updated_at` as tie-breaks — previously ordering was importance-first, which let a high-importance but off-topic memory outrank the best match as the store grows. No response shape change, no new configuration; all existing filters (`type`, `agent_id`, `tags`) behave the same.
- **Usage feedback is now always recorded** (learning signal ≠ diagnostics): `used_memory_ids` on `reasoning_complete_session` and `memory_record_usage_feedback` persist locally regardless of `MEMORY_TELEMETRY`. Feedback is the first-party signal that measures whether recall is actually helping, so it no longer shares a gate with opt-in diagnostics. Only *successful* feedback is exempt — failed feedback attempts (error codes, latency) are diagnostics and stay gated. Everything else (searches, saves, recalls, reports data) stays opt-in via `MEMORY_TELEMETRY=on`. `memory_record_usage_feedback` no longer returns `recorded: false` when telemetry is off. Nothing leaves your machine in either mode.
- **Report outputs are self-describing about telemetry**: when `MEMORY_TELEMETRY` is off, `memory_usage_report`, `memory_adoption_report`, and `memory_agent_scorecard` include a `telemetry_note` field in their JSON output so empty funnels cannot be mistaken for real zeros.
- `GUIDELINES.md` bumped to `2026-07-12.v5`: feedback reporting described as always-on for successful feedback; report tools clarified to need `MEMORY_TELEMETRY=on` for full funnels; task-start guidance now teaches the relevance-ranked, workspace-aware recall and the `source` provenance field (replay origins with `reasoning_get_trace`); **tag hygiene** — tags describe topics, not locations: do not put workspace/project names in tags, the server records workspace automatically (also stated in the `memory_save` tool description). The README AGENTS snippet gained the provenance hint.

### Fixed

- `memory_adoption_report` and `memory_agent_scorecard` crashed with "ambiguous column name: created_at" when called with `date_from`/`date_to` while session data existed — the session-table filter is now column-qualified in the queries that join `reasoning_steps`. (Pre-existing since 1.2.0, surfaced by the new coverage suite.)

## 1.2.5 (2026-07-11)

Theme: cut logging friction and make the docs tell the new story.

### Added

- **Batch steps**: `reasoning_add_step` accepts `steps: [{thought?, action?, observation?}, ...]` (max 20) to log several steps in one call — ideal for recording a stretch of finished work instead of pausing after every step. Insertion is atomic (all steps or none) and numbering stays sequential. Single-step calls and their response shape are unchanged.
- `keywords` in package.json and a registry submission playbook under `docs/growth/registry-submissions.md`.

### Changed

- **Telemetry is now opt-in**: `MEMORY_TELEMETRY` defaults to **off**; set `MEMORY_TELEMETRY=on` to record usage events locally. The report tools (`memory_usage_report`, `memory_adoption_report`, `memory_agent_scorecard`) only have data when it is on, and usage feedback is only persisted when it is on. Core features — auto-recall, stale-session cleanup, batch steps, memory CRUD — work fully without it. Rationale: telemetry serves operators who run multiple agent personas and study their behavior; for single-agent users it was overhead with no benefit. If you were relying on the previous default, add `MEMORY_TELEMETRY=on` to your MCP config env.
- **`memory_record_usage_feedback` degrades softly when telemetry is off**: instead of a hard error, it validates inputs normally and returns `{recorded: false, ...}` with a warning explaining how to enable telemetry. Validation failures (unknown memory id, unverifiable event) still return real errors. The telemetry check now runs after input validation.
- **GUIDELINES.md rewritten around the task lifecycle** (`2026-07-11.v1`): task start (act on `related_memories`, close forgotten sessions), during (log decisions, batch mode, mark pivotal steps), task end (`used_memory_ids`, opt-in memory save). All 20 tools are now documented in the guide, including the audit and report layers.
- **README rewritten as a user-facing landing page**: npx quick-install for Claude Code / Claude Desktop / Codex / Cursor / Antigravity, a "why this one" comparison, configuration table, and an updated AGENTS.md snippet matching the v1.2.x lifecycle. Telemetry is presented as an optional operator feature rather than a headline.

## 1.2.0 (2026-07-10)

Theme: close the memory value loop — recall becomes automatic, cleanup becomes automatic, and usefulness becomes measurable.

### Added

- **Auto-recall in `reasoning_start_session`**: the response now includes `related_memories` — up to 3 saved memories relevant to the session title (id, type, importance, tags, snippet), matched via full-text search. Configure the limit with `MEMORY_AUTO_RECALL_LIMIT` (default 3, `0` disables). Recall is best-effort: a failed lookup never blocks session creation.
- **Stale-session cleanup**: `in_progress` sessions untouched for longer than `MEMORY_SESSION_TTL_HOURS` (default 24, `0` disables) are automatically marked `abandoned` (conclusion `auto-abandoned: stale session`) the next time `reasoning_start_session` is called. The response reports `auto_abandoned_sessions` when cleanup happened, and lists up to 5 other still-open sessions under `open_sessions` with an `open_sessions_warning`.
- **Usage feedback at completion**: `reasoning_complete_session` accepts `used_memory_ids` (string[], max 50) — ids of memories that actually helped during the session. The server records a `used` usage-feedback telemetry event per id; unknown ids produce warnings instead of errors. The response includes `used_memory_feedback_recorded`.
- **Recall telemetry**: `memory_search` and `memory_list` events now record the returned memory ids (bounded to 20) in `output_shape.memory_ids`, so recalled-but-unused memories become measurable.
- `CHANGELOG.md`, GitHub Actions CI (`npm test` on Node 22), and direct unit tests for the memory CRUD tools.

### Changed

- **`memory_record_usage_feedback` verification widened**: `event_id` may now reference any event that recalled the memory — `memory_get`, `memory_search`, or `memory_list` (previously only `memory_get`, which made verified feedback impossible in practice). Feedback without `event_id` is unchanged.
- **Adoption/scorecard reports** count feedback events regardless of `related_event_id`, so feedback recorded via `reasoning_complete_session` is included.
- **`memory_record_usage_feedback` output**: returns `{recorded: true, memory_id, usefulness}` instead of an `event_id` field that was always `null`.
- Documentation now matches actual behavior of `memory_mode='auto'`: it does **not** save a memory on its own; a memory is only created with `save_as_memory=true` or `memory_mode='always'`. (Behavior unchanged — the docs were wrong.) GUIDELINES version bumped to `2026-07-10.v1`.
- Tag filters (`tags` on search/list) treat `%`, `_`, and `\` literally instead of as SQL LIKE wildcards.

### Fixed

- Telemetry `not_saved_reason_category` now correctly records `zero_step` for zero-step completions (substring mismatch made it unreachable).
- Stale internal references to better-sqlite3; two accidentally tracked temp `.db` files removed from git.

### Upgrade notes

- Existing dangling `in_progress` sessions will be auto-abandoned on your first `reasoning_start_session` after upgrading. This is intended cleanup; set `MEMORY_SESSION_TTL_HOURS=0` before starting the server if you want to keep them open.
- No schema migration required; the SQLite database is fully compatible.

## 1.1.5 and earlier

See git history.
