'use strict';
// Last-Line Deduper — make.fun entry point (repository root main.ts).
//
// Grader contract (kit RULES.txt):
//   node main.ts            (no arguments, cwd is not the repo)
//   reads the unique file /input/<id>.in, writes /output/<id>.out,
//   stdin is empty, stdout is not read, must exit 0.
//   Node 22.23.4, built-in modules only. This file uses plain JS syntax
//   plus erasable type annotations, so Node's type stripping runs it
//   directly (no enum/namespace/parameter properties).
//
// Compatibility modes (local use and tests):
//   node main.ts <input> <output>   file -> file
//   node main.ts <input>            file -> stdout
//   node main.ts - <output>         stdin -> file
//   node main.ts                    stdin -> stdout (only when /input
//                                   does not exist, i.e. not the grader)
//
// Task: remove duplicate lines, keep only the last occurrence of each
// line, output in order of last occurrence, byte-exact, single trailing
// newline.
//
// Byte-exactness: lines are never decoded. The engine works purely on
// byte ranges of the input buffer, so every byte round-trips exactly --
// including invalid UTF-8 sequences, NUL bytes and '\r' (ordinary line
// content; only '\n' separates lines).
//
// Engine: collect line start offsets, then scan lines back to front
// (first sighting from the end == last occurrence) probing an
// open-addressing hash table keyed by an FNV-1a hash of the raw line
// bytes. A hash hit is always verified byte for byte, so collisions
// cost time, never correctness. Kept ranges are copied once into a
// single pre-sized output buffer.
//
// This replaces the previous split/Set/join and latin1-slice engines:
// no whole-input string decode, no per-line string allocation, no
// join/re-encode pass. Measured on the kit p1-practice input (4.1 MB,
// 739,500 lines) the dedupe itself drops from ~261 ms to ~123 ms
// (min of repeated runs, local Node 24), and it also wins at average
// line lengths of 40/160/500 bytes in synthetic tests.
const fs = require('fs');
const path = require('path');

function dedupeHash(buf: Buffer): Buffer {
  if (buf.length === 0) return buf;
  // Line start offsets in a growable typed array.
  let starts: Int32Array = new Int32Array(1024);
  let n = 0;
  let pos = 0;
  while (pos < buf.length) {
    if (n === starts.length) {
      const bigger = new Int32Array(starts.length * 2);
      bigger.set(starts);
      starts = bigger;
    }
    starts[n++] = pos;
    const nl = buf.indexOf(10, pos);
    if (nl === -1) break;
    pos = nl + 1;
  }
  // If buf ends with '\n', the loop ends with pos === buf.length and no
  // extra start is pushed: correct, there is no line after the final '\n'.
  // lastEnd is the end offset of the final line either way.
  const lastEnd = buf[buf.length - 1] === 10 ? buf.length - 1 : buf.length;
  // Hash table of line indices, load factor at most 1/2 (only distinct
  // lines are inserted), linear probing.
  let cap = 16;
  while (cap < n * 2) cap <<= 1;
  const table = new Int32Array(cap).fill(-1);
  const mask = cap - 1;
  const kept: number[] = []; // [start, end) byte ranges, back to front
  let total = 0;
  let nextStart = buf.length;
  for (let i = n - 1; i >= 0; i--) {
    const s = starts[i];
    const e = i === n - 1 ? lastEnd : nextStart - 1;
    nextStart = s;
    const len = e - s;
    let h = (2166136261 ^ len) | 0; // FNV-1a offset basis, seeded by len
    for (let j = s; j < e; j++) {
      h ^= buf[j];
      h = Math.imul(h, 16777619); // FNV prime
    }
    let slot = h & mask;
    let dup = false;
    for (;;) {
      const idx = table[slot];
      if (idx === -1) {
        table[slot] = i;
        break;
      }
      const s2 = starts[idx];
      const e2 = idx === n - 1 ? lastEnd : starts[idx + 1] - 1;
      if (e2 - s2 === len) {
        let eq = true;
        for (let j = 0; j < len; j++) {
          if (buf[s + j] !== buf[s2 + j]) { eq = false; break; }
        }
        if (eq) { dup = true; break; }
      }
      slot = (slot + 1) & mask;
    }
    if (!dup) {
      kept.push(s, e);
      total += len + 1;
    }
  }
  const out = Buffer.allocUnsafe(total);
  let o = 0;
  for (let i = kept.length - 2; i >= 0; i -= 2) {
    buf.copy(out, o, kept[i], kept[i + 1]);
    o += kept[i + 1] - kept[i];
    out[o++] = 10;
  }
  return out;
}

function dedupe(buf: Buffer): Buffer {
  return dedupeHash(buf);
}

// Grader contract: /input holds exactly one <id>.in file; the answer
// goes to /output/<id>.out. Exported with directory parameters so tests
// can simulate the contract in temp directories without touching /input.
function resolveContract(inputDir: string, outputDir: string):
  { inPath: string, outPath: string } | null {
  let names: string[];
  try {
    names = fs.readdirSync(inputDir);
  } catch {
    return null; // no /input directory: not the grader environment
  }
  const inName = names.find((n: string) => n.endsWith('.in'));
  if (!inName) return null;
  const id = inName.slice(0, -3);
  return {
    inPath: path.join(inputDir, inName),
    outPath: path.join(outputDir, id + '.out'),
  };
}

function runContract(inputDir: string, outputDir: string): boolean {
  const target = resolveContract(inputDir, outputDir);
  if (!target) return false;
  const input = fs.readFileSync(target.inPath);
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(target.outPath, dedupe(input));
  return true;
}

function main(): void {
  const inPath = process.argv[2];
  const outPath = process.argv[3];
  if (!inPath) {
    // No arguments: grader contract if /input is present, else stdin.
    if (runContract('/input', '/output')) return;
    fs.writeSync(1, dedupe(fs.readFileSync(0)));
    return;
  }
  const input = inPath === '-' ? fs.readFileSync(0) : fs.readFileSync(inPath);
  const output = dedupe(input);
  if (outPath && outPath !== '-') fs.writeFileSync(outPath, output);
  else fs.writeSync(1, output);
}

if (require.main === module) main();
// dedupeString/dedupeOffsets are kept as aliases of the hash engine so
// older local tests importing those names keep working.
module.exports = {
  dedupe,
  dedupeHash,
  dedupeString: dedupeHash,
  dedupeOffsets: dedupeHash,
  resolveContract,
  runContract,
  run: main,
};
