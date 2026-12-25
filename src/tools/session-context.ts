import type { DatabaseSync } from "node:sqlite";
import { normalizeWorkspace } from "../constants.js";
import { compactSnippetText } from "../utils.js";

/** Conclusion written by abandonStaleSessions; carries no searchable content. */
export const AUTO_ABANDONED_CONCLUSION = "auto-abandoned: stale session";

const SESSION_LIMIT = 3;
const SUMMARY_CHARS = 300;

export interface SessionSummary {
  session_id: string;
  title: string;
  status: string;
  same_chat: boolean;
  updated_at: string;
  /** The conclusion, or the latest step while there is none. */
  summary: string;
}

const openedSessionIds = new Set<string>();

export function rememberOpenedSession(id: string): void {
  openedSessionIds.add(id);
}

/**
 * Sessions opened by this server process. Claude Code runs one process per
 * chat and shares it with the chat's subagents. Desktop apps launch from "/"
 * or home and may serve several chats, so there nothing counts as same-chat.
 */
function sameChatSessionIds(): string[] {
  return normalizeWorkspace(process.cwd()) === null ? [] : [...openedSessionIds];
}

/**
 * Same-chat sessions first, then the newest ones of `workspace`. With a null
 * workspace only same-chat sessions are returned.
 */
export function listRecentSessions(
  database: DatabaseSync,
  workspace: string | null,
  excludeIds: string[] = []
): SessionSummary[] {
  try {
    const rows = database
      .prepare(
        `SELECT * FROM (
           SELECT s.id, s.title, s.status, s.updated_at,
                  s.id IN (SELECT value FROM json_each(?)) AS same_chat,
                  s.workspace = ? AS same_project,
                  COALESCE(
                    NULLIF(s.conclusion, ?),
                    (SELECT concat_ws(' ', t.thought, t.action, t.observation)
                     FROM reasoning_steps t WHERE t.session_id = s.id
                     ORDER BY t.step_number DESC LIMIT 1)
                  ) AS summary
           FROM reasoning_sessions s
           WHERE s.id NOT IN (SELECT value FROM json_each(?))
         )
         WHERE (same_chat OR same_project) AND summary IS NOT NULL
         ORDER BY same_chat DESC, updated_at DESC
         LIMIT ?`
      )
      .all(
        JSON.stringify(sameChatSessionIds()),
        workspace,
        AUTO_ABANDONED_CONCLUSION,
        JSON.stringify(excludeIds),
        SESSION_LIMIT
      ) as Array<{
      id: string;
      title: string;
      status: string;
      updated_at: string;
      same_chat: number;
      summary: string;
    }>;
    return rows.map((row) => ({
      session_id: row.id,
      title: row.title,
      status: row.status,
      same_chat: row.same_chat === 1,
      updated_at: row.updated_at,
      summary: compactSnippetText(row.summary, SUMMARY_CHARS),
    }));
  } catch {
    // Context is best-effort; it must never block a session or the guide.
    return [];
  }
}
