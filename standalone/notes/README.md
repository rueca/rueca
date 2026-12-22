# Notes without a build

The notes loop for a page that has no dev server and no bundler of its own: a plain HTML file, a static folder.
It speaks the same format as the kit's notes (`.rueca/notes/<id>.json`), so the agent reads and answers them the
same way (`skills/rueca/references/notes.md`).

- `rueca-notes.js`: add it to the page with a `<script>` tag. `ruecaNotes.snapshot()`, `.send()`, `.capture()`,
  `.watch()`, `.reply()`, `.done()`. The page draws its own pins.
- `notes-server.mjs`: run it beside the page, `node standalone/notes/notes-server.mjs --root <project>` (port 4388,
  Node 23.6 or later). It answers pages on any localhost port and nothing else.
- `notes-handler.ts`: the route itself, copied from `src/kit/notes-server/handler.ts` by `npm run sync`. Edit the
  source, not this copy.

This is the 0.2 skill's no-build route, kept working while the shell is React-only. The skill does not teach it.
