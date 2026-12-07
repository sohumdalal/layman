/**
 * Local-file storage (markdown + JSON/JSONL) under DATA_DIR.
 *  - sessions.json : DM thread -> the Slack message Layman is explaining
 *  - lessons.md    : corrections from the owner, injected into every prompt
 *  - log.jsonl     : every explanation and every owner question, for eval and review
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const DIR = process.env.DATA_DIR || process.env.AGENT_FILES_DIR || join(process.cwd(), ".data");
mkdirSync(DIR, { recursive: true });
const SESSIONS = join(DIR, "sessions.json");
const LESSONS = join(DIR, "lessons.md");
const LOG = join(DIR, "log.jsonl");

export type Session = {
  dmChannel: string;
  rootTs: string; // ts of Layman's first DM message; the DM thread id
  sourceChannel: string;
  sourceThreadTs: string;
  sourcePermalink?: string;
  sourceText: string;
  createdAt: string;
};

const key = (dmChannel: string, rootTs: string) => `${dmChannel}-${rootTs}`;

function readSessions(): Record<string, Session> {
  try {
    return existsSync(SESSIONS) ? JSON.parse(readFileSync(SESSIONS, "utf8")) : {};
  } catch {
    return {};
  }
}

export function saveSession(s: Session): void {
  const all = readSessions();
  all[key(s.dmChannel, s.rootTs)] = s;
  writeFileSync(SESSIONS, JSON.stringify(all, null, 2));
}

/** Slack gives the adapter conversationId "D123-<rootTs>" in a DM thread, or "D123" for a top-level DM. */
export function findSession(conversationId: string): Session | undefined {
  const all = readSessions();
  if (all[conversationId]) return all[conversationId];
  const bare = Object.values(all).filter((s) => s.dmChannel === conversationId);
  return bare.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

export function lessons(): string {
  return existsSync(LESSONS) ? readFileSync(LESSONS, "utf8").trim() : "";
}

export function addLesson(text: string): void {
  appendFileSync(LESSONS, `- ${new Date().toISOString().slice(0, 10)}: ${text.trim()}\n`);
}

export function log(event: Record<string, unknown>): void {
  appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
}
