/**
 * Layman: react with :thinking_face: on any Slack message and get a plain-English,
 * source-checked explanation in your DM. Ask follow-ups there. The reaction stays private.
 */
import { Agent } from "@mastra/core/agent";
import { Mastra } from "@mastra/core/mastra";
import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { Observability } from "@mastra/observability";
import { OtelExporter } from "@mastra/otel-exporter";
import { serve } from "@astropods/adapter-core";
import { LaymanAdapter } from "./adapter";
import { instructions } from "./instructions";
import { githubGetFile, githubGetPr, githubSearchCode, githubSearchIssues } from "./tools/github";
import { saveLesson, slackReadThread, slackSearch } from "./tools/slack";

const memory = new Memory({
  storage: new LibSQLStore({ id: "memory", url: process.env.MEMORY_DB_URL || ":memory:" }),
});

function otlpTracesEndpoint(): string {
  const raw = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || "http://localhost:4318";
  try {
    const url = new URL(raw);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/traces";
    return url.toString();
  } catch {
    return `${raw.replace(/\/+$/, "")}/v1/traces`;
  }
}

const observability = new Observability({
  configs: {
    otel: {
      serviceName: "layman",
      exporters: [
        new OtelExporter({ provider: { custom: { endpoint: otlpTracesEndpoint(), protocol: "http/protobuf" } } }),
      ],
    },
  },
});

const MODELS = ["anthropic/claude-sonnet-4-5"];

const agent = new Agent({
  id: "layman",
  name: "Layman",
  instructions: () => instructions(),
  model: ({ requestContext }) => requestContext.get<"model", string | undefined>("model") ?? MODELS[0],
  memory,
  tools: {
    githubSearchCode,
    githubGetFile,
    githubGetPr,
    githubSearchIssues,
    slackReadThread,
    slackSearch,
    saveLesson,
  },
  defaultOptions: { tracingOptions: { tags: ["astro", "agent:layman"], metadata: { agent_id: "layman" } } },
});

new Mastra({ agents: { layman: agent }, observability });

serve(new LaymanAdapter(agent));
