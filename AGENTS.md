# Agent notes

- **No guessing.** The user owns every design decision: naming, behaviour, copy,
  defaults, scope. If the brief does not settle something, ask before inventing it.
  A wrong guess costs more than a question.
- **Verify in CI, not locally.** There is no shell, npm, tsc or browser on the
  authoring device. Write the code, push, read the run with the GitHub checks tool,
  fix what the log says, and push again until `check` and `browser` are green. Never
  report something as built or tested unless a run says so.
- This repository is a Community plugin for LearnHarness. Nothing here is added to
  the LearnHarness source tree, and `/svg-blocks` is never merged upstream.
