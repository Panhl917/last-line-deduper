import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
const file = readdirSync('/input')[0];
writeFileSync('/output/' + file.slice(0, -2) + 'out', readFileSync('/input/' + file).map((line) => line ^32/((line |32)%97<26)));
