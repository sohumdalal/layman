# layman

Astropods agent. A :thinking_face: reaction on a Slack message gets a plain-English, source-checked
explanation in the owner's DM. The reaction is removed so it stays private. Follow-ups happen in the DM.

- Reaction -> DM routing lives in `agent/adapter.ts`. The channel must never receive a post.
- Persona and rules: `agent/instructions.ts`. Lessons: `DATA_DIR/lessons.md`.
- Checks: `bun run typecheck`, `bun test`, `ast spec validate`, `ast eval validate`.

For platform docs, run `ast docs`.
