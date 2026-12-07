/**
 * LaymanAdapter wraps the Mastra adapter and adds the privacy layer:
 *
 *  :thinking_face: on a channel message  ->  Layman removes the reaction, reads the thread,
 *  explains in the owner's DM, and posts NOTHING in the channel.
 *  Any DM message                        ->  normal reply, with the explained message as context.
 *
 * The messaging layer forwards a reaction as a prompt that starts with
 * "[reaction :emoji: added by <@USER> on message]" and sets conversationId to
 * "<channel>-<threadTs>". Those two facts are all this file relies on.
 */
import { MastraAdapter } from "@astropods/adapter-mastra";
import type { AgentAdapter, StreamHooks, StreamOptions } from "@astropods/adapter-core";
import type { Agent } from "@mastra/core/agent";
import { findSession, log, saveSession } from "./store";
import { displayName, openDm, permalink, postMessage, readThread, removeOwnReaction } from "./slack";
import { startShortcutListener } from "./shortcut";

const TRIGGER = process.env.LAYMAN_REACTION || "thinking_face";
const OWNER = process.env.OWNER_SLACK_USER_ID; // only this user can trigger Layman
const REACTION_RE = new RegExp(`^\\[reaction :${TRIGGER}: added by <@([A-Z0-9]+)> on message\\]\\n?`);

export class LaymanAdapter implements AgentAdapter {
  name = "Layman";
  private inner: MastraAdapter;

  constructor(agent: Agent) {
    this.inner = new MastraAdapter(agent);
    startShortcutListener((p) =>
      this.explainToDm({ owner: p.userId, channel: p.channel, threadTs: p.threadTs, messageTs: p.messageTs, text: p.text }),
    );
  }

  getConfig() {
    return this.inner.getConfig();
  }

  async stream(prompt: string, hooks: StreamHooks, options: StreamOptions): Promise<void> {
    const m = REACTION_RE.exec(prompt);
    if (m) {
      await this.explainFromReaction(m[1], prompt.slice(m[0].length), hooks, options);
      return;
    }
    // Private triggers that need no reaction: "/layman <link>" or a pasted message link.
    // The messaging layer would answer a slash command in the channel, so finish silently and DM instead.
    const link = parseMessageLink(prompt);
    if (link || prompt.trim().toLowerCase() === "layman") {
      if (!OWNER || options.userId === OWNER) {
        if (link) {
          await this.explainToDm({ owner: options.userId, channel: link.channel, threadTs: link.threadTs, messageTs: link.ts });
        } else {
          const dm = await openDm(options.userId);
          if (dm) await postMessage(dm, "Use `/layman <message link>`, or pick *Explain with Layman* from a message's More actions menu.");
        }
      }
      hooks.onFinish();
      return;
    }
    await this.answerInDm(prompt, hooks, options);
  }

  private async explainFromReaction(reactor: string, text: string, hooks: StreamHooks, options: StreamOptions) {
    // Nothing is ever posted to the channel: finish without a chunk.
    if (!OWNER || reactor === OWNER) {
      const i = options.conversationId.indexOf("-");
      const channel = options.conversationId.slice(0, i);
      const threadTs = options.conversationId.slice(i + 1);
      // The adapter gives the thread root, not the exact reacted ts. Match by text to find it.
      const thread = await readThread(channel, threadTs);
      const target = thread.find((t) => t.text && t.text.trim() === text.trim()) ?? thread[0];
      if (target?.ts) await removeOwnReaction(channel, target.ts, TRIGGER); // keeps the reaction short-lived
      await this.explainToDm({ owner: reactor, channel, threadTs, messageTs: target?.ts ?? threadTs, text });
    }
    hooks.onFinish();
  }

  /** Shared by every trigger (reaction, shortcut, slash command, pasted link). Posts only to the owner's DM. */
  async explainToDm(a: { owner: string; channel: string; threadTs: string; messageTs: string; text?: string }) {
    if (OWNER && a.owner !== OWNER) return;
    const thread = await readThread(a.channel, a.threadTs);
    const target = thread.find((t) => t.ts === a.messageTs);
    const text = a.text || target?.text || "";
    const dm = await openDm(a.owner);
    if (!dm) {
      console.error("[layman] cannot open DM; check SLACK_BOT_TOKEN has im:write");
      return;
    }
    if (!text && !thread.length) {
      await postMessage(dm, "I could not read that message. I may not have access to that channel.");
      return;
    }

    const link = await permalink(a.channel, a.messageTs);
    const names = new Map<string, string>();
    for (const t of thread) if (t.user && !names.has(t.user)) names.set(t.user, await displayName(t.user));
    const context = thread
      .slice(0, 30)
      .map((t) => `${names.get(t.user ?? "") ?? t.user ?? "unknown"}: ${t.text ?? ""}`)
      .join("\n");

    const ask =
      `Explain this Slack message for me.\nSource: ${link ?? "(no link)"}\nChannel id: ${a.channel}, thread ts: ${a.threadTs}\n\n` +
      `MESSAGE:\n${text}\n\nTHREAD CONTEXT (oldest first):\n${context}`;

    const answer = await this.collect(ask, { conversationId: dm, userId: a.owner });
    const rootTs = await postMessage(dm, `${answer}\n\n_Source: ${link ?? "unknown"}_`);
    if (rootTs) {
      saveSession({
        dmChannel: dm,
        rootTs,
        sourceChannel: a.channel,
        sourceThreadTs: a.threadTs,
        sourcePermalink: link,
        sourceText: text,
        createdAt: new Date().toISOString(),
      });
    }
    log({ kind: "explain", source: link, message: text, answer });
  }

  private async answerInDm(prompt: string, hooks: StreamHooks, options: StreamOptions) {
    const s = findSession(options.conversationId);
    const framed = s
      ? `[Context: you explained this Slack message: ${s.sourcePermalink ?? "no link"} (channel ${s.sourceChannel}, thread ${s.sourceThreadTs}).\n` +
        `Message text: ${s.sourceText.slice(0, 1500)}]\n\nOwner asks: ${prompt}`
      : prompt;
    log({ kind: "question", conversation: options.conversationId, question: prompt, hasSession: !!s });
    await this.inner.stream(framed, hooks, options);
  }

  /** Run the inner agent and return its text instead of streaming it. */
  private async collect(prompt: string, options: StreamOptions): Promise<string> {
    let out = "";
    let failure: Error | undefined;
    const hooks: StreamHooks = {
      onChunk: (t) => void (out += t),
      onStatusUpdate: () => {},
      onError: (e) => void (failure = e),
      onFinish: () => {},
      onTranscript: () => {},
      onAudioChunk: () => {},
      onAudioEnd: () => {},
      onFile: () => {},
    };
    await this.inner.stream(prompt, hooks, options);
    if (failure && !out) return `I could not explain this message: ${failure.message}`;
    return out.trim() || "I could not produce an explanation.";
  }
}

/** Parse a Slack message permalink, e.g. https://x.slack.com/archives/C123/p1700000000123456?thread_ts=1699.1 */
export function parseMessageLink(text: string): { channel: string; ts: string; threadTs: string } | undefined {
  const m = /^<?https:\/\/[\w.-]+\.slack\.com\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})(\?[^>\s|]*)?(?:\|[^>]*)?>?$/.exec(text.trim());
  if (!m) return undefined;
  const ts = `${m[2]}.${m[3]}`;
  const threadTs = /thread_ts=(\d+\.\d+)/.exec(m[4] ?? "")?.[1] ?? ts;
  return { channel: m[1], ts, threadTs };
}
