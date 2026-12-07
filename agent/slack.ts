/**
 * Thin Slack Web API client (fetch only).
 *
 * Two tokens, two jobs:
 *  - SLACK_BOT_TOKEN  posts Layman's DMs.
 *  - SLACK_USER_TOKEN acts as the owner: reads threads they can see, searches,
 *    and removes the owner's own :thinking_face: so the reaction stays private.
 */

const API = "https://slack.com/api";

type SlackResult = { ok: boolean; error?: string; [key: string]: any };

async function call(method: string, token: string | undefined, body: Record<string, unknown>): Promise<SlackResult> {
  if (!token) return { ok: false, error: "missing_token" };
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as SlackResult;
}

const bot = () => process.env.SLACK_BOT_TOKEN;
const user = () => process.env.SLACK_USER_TOKEN;

export type SlackMessage = { ts: string; user?: string; text?: string; thread_ts?: string };

/** Open (or reuse) the DM between the bot and a user. Returns the DM channel id. */
export async function openDm(userId: string): Promise<string | undefined> {
  const r = await call("conversations.open", bot(), { users: userId });
  return r.ok ? r.channel?.id : undefined;
}

export async function postMessage(channel: string, text: string, threadTs?: string): Promise<string | undefined> {
  const r = await call("chat.postMessage", bot(), {
    channel,
    text,
    thread_ts: threadTs,
    unfurl_links: false,
    mrkdwn: true,
  });
  if (!r.ok) console.error(`[layman] chat.postMessage failed: ${r.error}`);
  return r.ok ? r.ts : undefined;
}

/** Remove the owner's own reaction. Needs SLACK_USER_TOKEN with reactions:write. */
export async function removeOwnReaction(channel: string, ts: string, name: string): Promise<boolean> {
  const r = await call("reactions.remove", user(), { channel, timestamp: ts, name });
  if (!r.ok) console.warn(`[layman] reactions.remove failed: ${r.error}`);
  return r.ok;
}

/** Read a whole thread (or one message when ts has no replies). User token first, bot token as fallback. */
export async function readThread(channel: string, ts: string, limit = 50): Promise<SlackMessage[]> {
  for (const token of [user(), bot()]) {
    const r = await call("conversations.replies", token, { channel, ts, limit });
    if (r.ok) return (r.messages ?? []) as SlackMessage[];
  }
  return [];
}

export async function permalink(channel: string, ts: string): Promise<string | undefined> {
  for (const token of [user(), bot()]) {
    const r = await call("chat.getPermalink", token, { channel, message_ts: ts });
    if (r.ok) return r.permalink as string;
  }
  return undefined;
}

export async function searchMessages(query: string, count = 10): Promise<string[]> {
  const r = await call("search.messages", user(), { query, count });
  if (!r.ok) return [`Slack search failed: ${r.error}`];
  return (r.messages?.matches ?? []).map(
    (m: any) => `#${m.channel?.name ?? "?"} @${m.username ?? "?"}: ${m.text}\n${m.permalink}`,
  );
}

const nameCache = new Map<string, string>();
export async function displayName(userId: string): Promise<string> {
  const hit = nameCache.get(userId);
  if (hit) return hit;
  const r = await call("users.info", user() ?? bot(), { user: userId });
  const name = r.ok ? (r.user?.profile?.display_name || r.user?.real_name || userId) : userId;
  nameCache.set(userId, name);
  return name;
}
