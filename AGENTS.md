## Stability Rules For Future Codex Turns

These rules exist because image-heavy and attachment-heavy turns can otherwise
look stuck in Codex Desktop.

- After receiving local images or attachments, start with a visible action within
  30 seconds: inspect the files, summarize what was read, or run a small command.
- Do not spend a long hidden reasoning phase after viewing images. If the task is
  ambiguous, state the ambiguity briefly and continue with a reasonable default.
- For image/video/API generation tasks, first create a short executable plan or
  dry-run request body before opening external documentation.
- Avoid dumping dynamic web pages or large HTML/JS bundles into context. Prefer
  official API endpoints, small excerpts, `rg`, `sed` ranges, or dry-run scripts.
- For multiple images, inspect metadata first, then view only the images needed
  for the next step. Keep each update tied to a concrete action.
- If an external service needs public image URLs, say that immediately and create
  a script/config that accepts URLs instead of continuing to reason silently.
- If no tool call or user-visible update has happened for more than 60 seconds,
  send a brief status update before continuing.
