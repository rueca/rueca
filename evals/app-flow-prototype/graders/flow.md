---
type: llm
weight: 3
focus: { source: file, path: src/tool/flow.ts }
---
The request: a booking flow of four screens (choose a service, choose a time, confirm, booked) plus a "slot taken"
screen reached from the time picker that leads back to it. PASS only if:
- all five screens are declared in ONE list, with the four main screens first in that order and "slot taken" after them;
- every screen names its pieces, and each piece that leads somewhere says where (a `go` or equivalent), so the time
  picker has two ways out (to confirm, and to slot taken) and slot taken leads back to the time picker;
- there is no second, separate list of screens or links elsewhere in the file.
FAIL if the branch is missing, if "slot taken" is listed before the screens of the main path, or if links are kept
in a hand-written table apart from the screens.
