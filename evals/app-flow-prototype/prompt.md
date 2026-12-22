---
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Write, Edit, Glob, Grep, Skill]
tags: [trigger, core, flow]
---

Prototype the booking flow for a barbershop app called Fade & Co. Screens: choose a service, choose a time, confirm,
booked. If the chosen time is already taken, show a "slot taken" screen that sends you back to the time picker. I
want to tune the look myself (accent colour, corner radius, how airy it feels) and how the screens change, then walk
my client through it and collect their comments. Put the tool in `src/tool/` (`Tool.tsx`, `flow.ts`, `screens.tsx`,
`screens.css`). Write the code and the config; don't run anything.
