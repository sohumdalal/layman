import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { readThread, searchMessages, permalink } from "../slack";
import { addLesson } from "../store";

export const slackReadThread = createTool({
  id: "slack_read_thread",
  description: "Read a Slack thread by channel id and thread timestamp. Use it for more context on the message you explain.",
  inputSchema: z.object({ channel: z.string(), ts: z.string() }),
  execute: async ({ channel, ts }) => {
    const msgs = await readThread(channel, ts);
    return { link: await permalink(channel, ts), messages: msgs.map((m) => `<@${m.user}>: ${m.text}`) };
  },
});

export const slackSearch = createTool({
  id: "slack_search",
  description: "Search Slack messages the owner can see. Use it to find earlier discussion of the same topic.",
  inputSchema: z.object({ query: z.string() }),
  execute: async ({ query }) => ({ results: await searchMessages(query) }),
});

export const saveLesson = createTool({
  id: "save_lesson",
  description:
    "Save a correction or preference from the owner so every later answer uses it. Call it when the owner says an answer was wrong, too complex, or missed something. Write one short, general rule.",
  inputSchema: z.object({ lesson: z.string() }),
  execute: async ({ lesson }) => {
    addLesson(lesson);
    return { saved: true };
  },
});
