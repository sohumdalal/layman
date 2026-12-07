/**
 * Fully private trigger: a Slack *message shortcut* ("Explain with Layman" in a message's
 * "More actions" menu). Nothing is added to the message, so nobody can see you used it.
 *
 * The Astropods Slack adapter does not forward message shortcuts, so Layman listens itself,
 * through a small separate Slack app in Socket Mode (SLACK_SHORTCUT_APP_TOKEN, xapp-...).
 * Without that token this file does nothing.
 */

export type ShortcutPayload = {
  userId: string;
  channel: string;
  messageTs: string;
  threadTs: string;
  text: string;
};

type Handler = (p: ShortcutPayload) => Promise<void>;

const CALLBACK_ID = process.env.LAYMAN_SHORTCUT_CALLBACK_ID || "layman_explain";

async function wsUrl(appToken: string): Promise<string | undefined> {
  const res = await fetch("https://slack.com/api/apps.connections.open", {
    method: "POST",
    headers: { Authorization: `Bearer ${appToken}` },
  });
  const j = (await res.json()) as { ok: boolean; url?: string; error?: string };
  if (!j.ok) console.error(`[layman] shortcut socket: ${j.error}`);
  return j.url;
}

export function startShortcutListener(handler: Handler): void {
  const appToken = process.env.SLACK_SHORTCUT_APP_TOKEN;
  if (!appToken) return;

  const connect = async () => {
    const url = await wsUrl(appToken);
    if (!url) return void setTimeout(connect, 15_000);
    const ws = new WebSocket(url);
    ws.onmessage = (ev) => {
      let env: any;
      try {
        env = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (env.envelope_id) ws.send(JSON.stringify({ envelope_id: env.envelope_id })); // ack within 3s
      if (env.type === "disconnect") return void ws.close();
      const p = env.payload;
      if (env.type !== "interactive" || p?.type !== "message_action" || p.callback_id !== CALLBACK_ID) return;
      void handler({
        userId: p.user.id,
        channel: p.channel.id,
        messageTs: p.message.ts,
        threadTs: p.message.thread_ts ?? p.message.ts,
        text: p.message.text ?? "",
      }).catch((e) => console.error("[layman] shortcut handler failed", e));
    };
    ws.onclose = () => setTimeout(connect, 2_000);
    ws.onerror = () => ws.close();
  };
  void connect();
  console.log("[layman] message shortcut listener started");
}
