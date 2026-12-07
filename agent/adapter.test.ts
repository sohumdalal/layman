import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "layman-"));
const { saveSession, findSession, addLesson, lessons } = await import("./store");
const { instructions } = await import("./instructions");

describe("store", () => {
  test("finds a session by DM thread id and by bare DM channel", () => {
    saveSession({
      dmChannel: "D1", rootTs: "1.1", sourceChannel: "C1", sourceThreadTs: "9.9",
      sourceText: "hello", createdAt: new Date().toISOString(),
    });
    expect(findSession("D1-1.1")?.sourceChannel).toBe("C1");
    expect(findSession("D1")?.rootTs).toBe("1.1");
    expect(findSession("D2")).toBeUndefined();
  });

  test("lessons reach the instructions", () => {
    expect(lessons()).toBe("");
    addLesson("Always define 'idempotent'.");
    expect(instructions()).toContain("Always define 'idempotent'.");
  });
});

describe("parseMessageLink", () => {
  test("parses a permalink and a thread permalink", async () => {
    const { parseMessageLink } = await import("./adapter");
    expect(parseMessageLink("https://x.slack.com/archives/C123/p1700000000123456")).toEqual({
      channel: "C123", ts: "1700000000.123456", threadTs: "1700000000.123456",
    });
    expect(parseMessageLink("<https://x.slack.com/archives/C123/p1700000000123456?thread_ts=1699999999.000100&cid=C123>")?.threadTs)
      .toBe("1699999999.000100");
    expect(parseMessageLink("what is this https://x.slack.com/archives/C123/p1700000000123456")).toBeUndefined();
  });
});
