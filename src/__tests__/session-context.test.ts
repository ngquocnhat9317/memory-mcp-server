import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runMigrations } from "../migrations/index.js";
import { SERVER_INSTRUCTIONS } from "../server.js";
import { registerReasoningTools } from "../tools/reasoning.js";
import { registerUsageGuideTool } from "../tools/usage-guide.js";

type ToolResult = {
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  content: Array<{ type: "text"; text: string }>;
};
type Tools = Record<
  string,
  { handler: (params: Record<string, unknown>) => Promise<ToolResult> }
>;
type SessionSummary = {
  session_id: string;
  title: string;
  status: string;
  same_chat: boolean;
  updated_at: string;
  summary: string;
};

const HOME = "/proj/home";

async function withTools(
  run: (tools: Tools, db: DatabaseSync) => Promise<void>
): Promise<void> {
  const db = new DatabaseSync(":memory:");
  runMigrations(db);
  const server = new McpServer({ name: "test-server", version: "0.0.0" });
  registerReasoningTools(server, db);
  registerUsageGuideTool(server, db);
  try {
    await run((server as unknown as { _registeredTools: Tools })._registeredTools, db);
  } finally {
    db.close();
  }
}

async function withCwd<T>(cwd: string, run: () => Promise<T>): Promise<T> {
  const original = process.cwd;
  process.cwd = () => cwd;
  try {
    return await run();
  } finally {
    process.cwd = original;
  }
}

/** A session written by another server process: this process never opened it. */
function insertSession(
  db: DatabaseSync,
  id: string,
  fields: {
    title?: string;
    workspace?: string | null;
    status?: string;
    conclusion?: string | null;
    updatedAt?: string;
  } = {}
): void {
  const ts = fields.updatedAt ?? new Date(Date.now() - 60_000).toISOString();
  db.prepare(
    `INSERT INTO reasoning_sessions (id, title, status, conclusion, workspace, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    fields.title ?? id,
    fields.status ?? "completed",
    fields.conclusion === undefined ? `conclusion of ${id}` : fields.conclusion,
    fields.workspace === undefined ? HOME : fields.workspace,
    ts,
    ts
  );
}

async function start(
  tools: Tools,
  title: string,
  workspace = HOME
): Promise<{ id: string; recent: SessionSummary[]; raw: Record<string, unknown> }> {
  const result = await tools.reasoning_start_session.handler({ title, workspace });
  assert.equal(result.isError, undefined);
  const raw = result.structuredContent as Record<string, unknown>;
  return {
    id: raw.session_id as string,
    recent: (raw.recent_sessions ?? []) as SessionSummary[],
    raw,
  };
}

async function finish(
  tools: Tools,
  id: string,
  conclusion: string,
  extra: Record<string, unknown> = {}
): Promise<void> {
  const result = await tools.reasoning_complete_session.handler({
    session_id: id,
    conclusion,
    status: "completed",
    ...extra,
  });
  assert.equal(result.isError, undefined);
}

const ids = (sessions: SessionSummary[]) => sessions.map((s) => s.session_id);

test("start_session returns the previous session of the chat even when it was never saved as memory", async () => {
  await withTools(async (tools) => {
    const first = await start(tools, "alpha topic");
    assert.equal("recent_sessions" in first.raw, false, "omitted when there is nothing to show");
    await finish(tools, first.id, "alpha was settled on option B");

    const second = await start(tools, "unrelated wording");
    assert.deepEqual(ids(second.recent), [first.id]);
    assert.equal(second.recent[0].same_chat, true);
    assert.equal(second.recent[0].status, "completed");
    assert.equal(second.recent[0].summary, "alpha was settled on option B");
  });
});

test("same-chat sessions come first, then the newest of the project, capped at 3", async () => {
  await withTools(async (tools, db) => {
    const mine = await start(tools, "mine");
    await finish(tools, mine.id, "mine done");
    db.prepare(`UPDATE reasoning_sessions SET updated_at = ? WHERE id = ?`).run(
      "2026-01-01T00:00:00.000Z",
      mine.id
    );
    insertSession(db, "sess_old", { updatedAt: "2026-02-01T00:00:00.000Z" });
    insertSession(db, "sess_mid", { updatedAt: "2026-03-01T00:00:00.000Z" });
    insertSession(db, "sess_new", { updatedAt: "2026-04-01T00:00:00.000Z" });
    insertSession(db, "sess_away", { workspace: "/proj/away" });
    insertSession(db, "sess_unknown", { workspace: null });

    const next = await start(tools, "next");
    assert.deepEqual(ids(next.recent), [mine.id, "sess_new", "sess_mid"]);
    assert.deepEqual(next.recent.map((s) => s.same_chat), [true, false, false]);
  });
});

test("an open session is summarised by its latest step", async () => {
  await withTools(async (tools) => {
    const parent = await start(tools, "parent");
    await tools.reasoning_add_step.handler({
      session_id: parent.id,
      steps: [{ thought: "first" }, { action: "ran tests", observation: "two fail" }],
    });
    const child = await start(tools, "child");
    assert.deepEqual(ids(child.recent), [parent.id]);
    assert.equal(child.recent[0].status, "in_progress");
    assert.equal(child.recent[0].summary, "ran tests two fail");
  });
});

test("empty and auto-abandoned sessions without steps are skipped", async () => {
  await withTools(async (tools, db) => {
    await start(tools, "opened and left empty");
    insertSession(db, "sess_auto", {
      status: "abandoned",
      conclusion: "auto-abandoned: stale session",
    });
    assert.deepEqual((await start(tools, "next")).recent, []);
  });
});

test("a session already represented in related_memories is not repeated", async () => {
  await withTools(async (tools) => {
    const saved = await start(tools, "payroll export format");
    await finish(tools, saved.id, "payroll export format uses fixed columns", {
      save_as_memory: true,
    });
    const next = await start(tools, "payroll export format");
    assert.equal((next.raw.related_memories as unknown[]).length, 1);
    assert.deepEqual(next.recent, []);
  });
});

test("long summaries are cut to 300 characters", async () => {
  await withTools(async (tools) => {
    const first = await start(tools, "long");
    await finish(tools, first.id, "x".repeat(900));
    assert.equal((await start(tools, "next")).recent[0].summary.length, 300);
  });
});

test("get_usage_guide adds this chat's sessions, and only those", async () => {
  await withTools(async (tools, db) => {
    insertSession(db, "sess_other_chat");
    const before = await tools.get_usage_guide.handler({});
    assert.equal("current_chat_sessions" in before.structuredContent!, false);

    const parent = await start(tools, "parent task");
    await tools.reasoning_add_step.handler({
      session_id: parent.id,
      thought: "decided to split the module",
    });
    const after = await tools.get_usage_guide.handler({});
    const listed = after.structuredContent!.current_chat_sessions as SessionSummary[];
    assert.deepEqual(ids(listed), [parent.id]);
    assert.match(after.content[0].text, /decided to split the module/);
    assert.ok(after.content[0].text.startsWith(before.content[0].text));
  });
});

test("nothing counts as the same chat when the server runs outside a project", async () => {
  for (const cwd of ["/", os.homedir()]) {
    await withTools(async (tools) => {
      const first = await start(tools, "first");
      await finish(tools, first.id, "first done");
      await withCwd(cwd, async () => {
        const guide = await tools.get_usage_guide.handler({});
        assert.equal("current_chat_sessions" in guide.structuredContent!, false);
        const next = await start(tools, "next");
        assert.deepEqual(next.recent.map((s) => s.same_chat), [false]);
        assert.deepEqual((await start(tools, "away", "/proj/away")).recent, []);
      });
    });
  }
});

test("the guide and server instructions carry the subagent rule", () => {
  const guide = fs.readFileSync(
    fileURLToPath(new URL("../../GUIDELINES.md", import.meta.url)),
    "utf8"
  );
  assert.match(guide, /^## Subagents$/m);
  assert.match(guide, /`recent_sessions`/);
  assert.match(guide, /`current_chat_sessions`/);
  assert.match(guide, /read-only: no\s+session, no steps, no saved memory, no feedback/);
  assert.match(SERVER_INSTRUCTIONS, /Subagents are read-only here/);
});
