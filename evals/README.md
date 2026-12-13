# Evals

Eight cases for the skill. Each is a realistic request plus graders: `tool_used` checks the skill fired (or, for the
negative cases, didn't; `input_match: 'rueca'` means a neighbour skill firing instead doesn't count), and `regex` +
`llm` graders read the FILES the prompt names (`src/tool/Tool.tsx` etc.). Graders never read the transcript: an
`llm` judge only sees its first and last 12 messages (the code is written in the middle), and a regex over the trace
also matches the skill docs the agent read.

| Case | What it proves |
| --- | --- |
| app-flow-prototype | The core job: a four-screen flow with a branch, in the shell. The flow is declared once with the main path first; notes are wired (`useNotes`, `ruecaNotes()` in vite.config, `.rueca/` ignored); the artifact carries `data-layer` and never imports the kit; no chrome is added beside `<Shell>`; at most eight rows at rest |
| implicit-controls | The skill fires UNASKED: "add a couple of sliders so I can try values" on a one-screen prototype gets a schema and `<Controls>` in the shell, not hand-built inputs, and not a pile of controls nobody asked for |
| no-trigger-shader | The skill stays out of what it no longer covers: a shipped WebGL shader background |
| no-trigger-unrelated | …out of an unrelated typo fix |
| no-trigger-shipped-animation | …out of a shipped site animation ("make the hero logo spin") |
| no-trigger-settings-slider | …out of a text-size slider on a settings page (neighbour: a shipped feature) |
| no-trigger-chart | …out of a dashboard chart (neighbour: dataviz) |
| no-trigger-isometric | …out of an isometric explainer figure for docs (neighbour: anatomy) |

Not covered yet: answering a note (a fixture with a waiting `.rueca/notes` file), a Motion-only request, and a
Figma hand-off. The three new cases were written on 5 Dec 2026 with the skill and have not been run.

Run from the repo root. `--scaffold` seeds each case's starting files (fixture.sh, in this repo); Write/Edit must be
granted or the agent can't produce code. Each run is a full Claude session on your account.

```bash
claude plugin eval . --scaffold --allow-tools Write Edit --runs 1 --case app-flow-prototype
```

```bash
claude plugin eval . --scaffold --allow-tools Write Edit --runs 3 -j 3 --max-cost-usd 20
```

By default this also runs a no-plugin baseline, so the report shows what the skill adds.

## Gotchas
- "a file in the plugin has more than one name (a hard link)": the eval refuses to load while any file in the
  repo is hard-linked. Cloud sync (Google Drive / iCloud "Desktop & Documents") makes short-lived hard links
  while uploading, so a repo inside a synced folder fails at random. Run evals from a worktree outside it:

  ```bash
  git worktree add --detach ~/skill-eval HEAD
  ```

  then `cd ~/skill-eval` and run the eval there (`git -C ~/skill-eval checkout --detach <commit>` to update it).
- The CLI needs its own login (`claude auth login`); the desktop app's sign-in doesn't carry over.
- Don't run two evals at once — they share one rate limit and the second one times out.
