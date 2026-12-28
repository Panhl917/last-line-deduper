# Last-Line Deduper

![make.fun bounty](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)
![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/Panhl917/last-line-deduper/rank.svg)
![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/Panhl917/last-line-deduper/reward.svg)

Entry for the [Last-Line Deduper bounty on make.fun](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133): collapse duplicate lines keeping each line's last occurrence, in Node 22.

## How it works

`main.ts` runs with no arguments under the grader contract: it reads the single
`/input/<id>.in` file and writes `/output/<id>.out`. For local use it also
accepts `node main.ts <input> <output>` or stdin/stdout.

Lines are compared byte-exactly. The input is decoded as latin1 (a 1:1
byte-to-code-point mapping) so arbitrary bytes round-trip unchanged. Short
lines use a reverse scan with a `Set` (first sighting from the end is the last
occurrence); long lines use Buffer offsets with `Buffer.concat` on the original
byte ranges. The engine is chosen from a 64 KiB sample of average line length.
