# Layman

React with :thinking_face: on any Slack message. Layman explains it in plain English in your DM.
Ask follow-ups in the DM while the channel thread moves on.

## Triggers (most private first)

1. **Message shortcut** "Explain with Layman" (More actions menu). Fully private: nothing is added to the message. Needs the second app in `slack-shortcut-app-manifest.yml` and `SLACK_SHORTCUT_APP_TOKEN`.
2. **`/layman <message link>`** or paste a message link in the Layman DM. Fully private. The channel gets no post.
3. **:thinking_face: reaction.** Public for about one second, then Layman removes it (needs `SLACK_USER_TOKEN`).

## Flow

1. You use a trigger.
2. For the reaction, Layman removes it. The channel gets no post.
3. Layman reads the thread, checks claims against GitHub and Slack, and DMs you:
   one line, what it means, what it verified (with links), what it could not verify.
4. You reply in the DM thread. Layman keeps the source message as context.
5. If you say it was wrong or too complex, Layman saves a lesson. Every later answer follows it.

Privacy note: Slack reactions are public by nature. Use the shortcut or `/layman` when no one may see you used Layman.
Without `SLACK_USER_TOKEN`, a reaction stays visible.

## Setup

1. Create the Slack app from `slack-app-manifest.yml`. Install it. For the shortcut, also create the app from `slack-shortcut-app-manifest.yml`, install it, and make an app token (`connections:write`). Copy the bot token (xoxb), the user token (xoxp), and an app token (xapp, `connections:write`).
2. `bun install`
3. `ast project configure` and set the inputs in `astropods.yml`:
   `SLACK_BOT_TOKEN`, `SLACK_USER_TOKEN`, `OWNER_SLACK_USER_ID`, `GITHUB_TOKEN`, `GITHUB_SEARCH_SCOPE`, and the model key.
4. `ast project start`

## Layout

| Path | Purpose |
| --- | --- |
| `agent/adapter.ts` | Routes reactions to DMs, keeps the channel silent, adds DM context |
| `agent/instructions.ts` | Persona and rules; appends `lessons.md` live |
| `agent/tools/` | GitHub (code, files, PRs, issues), Slack (thread, search), `save_lesson` |
| `agent/store.ts` | Local files: sessions, lessons, `log.jsonl` (DATA_DIR) |
| `EVALUATION.yaml` | Plain English, Grounded, Needed clarification, Honest about gaps |

## Self-improvement loop

`ast eval push` activates `EVALUATION.yaml`. Each trace is scored for plain English and grounding.
"Needed clarification" uses your next message: a re-ask or correction lowers the score.
Add good and bad traces to a dataset with `ast dataset add`. Lessons you give in the DM apply at once.

## Known limits

- A reaction on a reply inside a thread: the platform gives the thread root, not the reply ts.
  Layman matches the reacted text inside the thread to find it. Duplicate texts can pick the wrong message.
- Whether an empty reply posts nothing in the channel must be checked on the first live test.
