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
// Byte-exactness: lines are compared as latin1 strings. Latin1 maps each
// byte 0x00-0xFF to the code point of the same value, so decoding and
// re-encoding round-trips every byte exactly -- including invalid UTF-8
// sequences, NUL bytes and '\r' (ordinary line content; only '\n'
// separates lines).
//
// Two engines, chosen by sampled average line length:
//  - short lines: decode whole input, split, reverse scan with a Set
//    (first sighting from the end == last occurrence), collect, reverse.
//  - long lines: work on Buffer offsets, latin1-slice each line only as
//    a Set key, and concat the kept byte ranges of the original buffer.
const fs = require('fs');
const path = require('path');

function dedupeString(buf: Buffer): Buffer {
  const lines = buf.toString('latin1').split('\n');
  // Input ends with a single '\n', so split leaves a trailing '' that is
  // not a line. If the input does not end with '\n', keep the last line.
  if (lines[lines.length - 1] === '') lines.pop();
  const seen = new Set<string>();
  const kept: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const size = seen.size;
    seen.add(line);
    if (seen.size !== size) kept.push(line);
  }
  kept.reverse();
  return Buffer.from(kept.join('\n') + '\n', 'latin1');
}

const NEWLINE = Buffer.from('\n');

function dedupeOffsets(buf: Buffer): Buffer {
  const starts: number[] = [];
  let pos = 0;
  while (pos < buf.length) {
    starts.push(pos);
    const nl = buf.indexOf(10, pos);
    if (nl === -1) break;
    pos = nl + 1;
  }
  // If buf ends with '\n', the loop ends with pos === buf.length and no
  // extra start is pushed: correct, there is no line after the final '\n'.
  const seen = new Set<string>();
  const kept: number[] = []; // [start, end) byte ranges, back to front
  for (let i = starts.length - 1; i >= 0; i--) {
    const s = starts[i];
    const e = i + 1 < starts.length ? starts[i + 1] - 1
      : (buf[buf.length - 1] === 10 ? buf.length - 1 : buf.length);
    const key = buf.toString('latin1', s, e);
    const size = seen.size;
    seen.add(key);
    if (seen.size !== size) kept.push(s, e);
  }
  const parts: Buffer[] = [];
  let total = 0;
  for (let i = kept.length - 2; i >= 0; i -= 2) {
    const s = kept[i], e = kept[i + 1];
    parts.push(buf.subarray(s, e), NEWLINE);
    total += e - s + 1;
  }
  return Buffer.concat(parts, total);
}

function dedupe(buf: Buffer): Buffer {
  if (buf.length === 0) return buf;
  // Sample the first 64 KiB to estimate average line length.
  const sampleLen = Math.min(buf.length, 65536);
  let newlines = 0;
  for (let i = 0; i < sampleLen; i++) if (buf[i] === 10) newlines++;
  const avgLine = newlines > 0 ? sampleLen / newlines : Infinity;
  return avgLine > 160 ? dedupeOffsets(buf) : dedupeString(buf);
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
module.exports = { dedupe, dedupeString, dedupeOffsets, resolveContract, runContract, run: main };
