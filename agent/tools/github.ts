import { createTool } from "@mastra/core/tools";
import { z } from "zod";

const gh = async (path: string, accept = "application/vnd.github+json") => {
  const token = process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { Accept: accept, ...(token ? { Authorization: `Bearer ${token}` } : {}), "User-Agent": "layman" },
  });
  if (!res.ok) return { error: `GitHub ${res.status}: ${(await res.text()).slice(0, 300)}` };
  return accept.includes("raw") ? { text: await res.text() } : { json: await res.json() };
};

/** Optional search scope, e.g. "org:my-company". Set GITHUB_SEARCH_SCOPE. */
const scope = () => process.env.GITHUB_SEARCH_SCOPE ?? "";

export const githubSearchCode = createTool({
  id: "github_search_code",
  description: "Search code on GitHub. Use it to check what a message says about the code. Returns repo, path, and a text match.",
  inputSchema: z.object({ query: z.string(), repo: z.string().optional().describe("owner/name") }),
  execute: async ({ query, repo }) => {
    const q = encodeURIComponent(`${query} ${repo ? `repo:${repo}` : scope()}`.trim());
    const r = await gh(`/search/code?q=${q}&per_page=8`, "application/vnd.github.text-match+json");
    if ("error" in r) return r;
    return (r.json.items ?? []).map((i: any) => ({
      repo: i.repository.full_name,
      path: i.path,
      url: i.html_url,
      match: i.text_matches?.[0]?.fragment?.slice(0, 300),
    }));
  },
});

export const githubGetFile = createTool({
  id: "github_get_file",
  description: "Read one file from a GitHub repo (first 400 lines).",
  inputSchema: z.object({ repo: z.string().describe("owner/name"), path: z.string(), ref: z.string().optional() }),
  execute: async ({ repo, path, ref }) => {
    const r = await gh(`/repos/${repo}/contents/${path}${ref ? `?ref=${ref}` : ""}`, "application/vnd.github.raw+json");
    if ("error" in r) return r;
    return { text: (r.text ?? "").split("\n").slice(0, 400).join("\n") };
  },
});

export const githubGetPr = createTool({
  id: "github_get_pr",
  description: "Get a pull request or issue: title, body, state, and changed files.",
  inputSchema: z.object({ repo: z.string().describe("owner/name"), number: z.number() }),
  execute: async ({ repo, number }) => {
    const pr = await gh(`/repos/${repo}/pulls/${number}`);
    if ("error" in pr) {
      const issue = await gh(`/repos/${repo}/issues/${number}`);
      if ("error" in issue) return issue;
      const i = issue.json;
      return { kind: "issue", title: i.title, state: i.state, body: (i.body ?? "").slice(0, 3000), url: i.html_url };
    }
    const files = await gh(`/repos/${repo}/pulls/${number}/files?per_page=40`);
    const p = pr.json;
    return {
      kind: "pull_request",
      title: p.title,
      state: p.merged ? "merged" : p.state,
      body: (p.body ?? "").slice(0, 3000),
      url: p.html_url,
      files: "json" in files ? files.json.map((f: any) => `${f.status} ${f.filename} (+${f.additions}/-${f.deletions})`) : [],
    };
  },
});

export const githubSearchIssues = createTool({
  id: "github_search_issues",
  description: "Search GitHub issues and pull requests.",
  inputSchema: z.object({ query: z.string() }),
  execute: async ({ query }) => {
    const r = await gh(`/search/issues?q=${encodeURIComponent(`${query} ${scope()}`.trim())}&per_page=8`);
    if ("error" in r) return r;
    return (r.json.items ?? []).map((i: any) => ({ title: i.title, state: i.state, url: i.html_url }));
  },
});
