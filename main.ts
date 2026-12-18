const { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = require("node:fs");

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
if (process.env.MAKEFUN_OUTPUT_DIR) mkdirSync(outDir, { recursive: true, mode: 0o755 });

const files = readdirSync(inDir);
const inFile = files.find((f) => f.endsWith(".in")) ?? files[0];
const id = inFile.endsWith(".in") ? inFile.slice(0, -3) : inFile;
const buf = readFileSync(`${inDir}/${inFile}`);
const n = buf.length;

let cap = 1 << 17; // 131072 slots
let mask = cap - 1;
let table = new Int32Array(cap);

let eCap = 1 << 16; // 65536 distinct entries
let eStart = new Int32Array(eCap);
let eLen = new Int32Array(eCap);
let eCount = new Int32Array(eCap);
let eHash = new Int32Array(eCap);
let distinct = 0;

function growEntries() {
  const nextCap = eCap << 1;
  const ns = new Int32Array(nextCap);
  const nl = new Int32Array(nextCap);
  const nc = new Int32Array(nextCap);
  const nh = new Int32Array(nextCap);
  ns.set(eStart);
  nl.set(eLen);
  nc.set(eCount);
  nh.set(eHash);
  eStart = ns;
  eLen = nl;
  eCount = nc;
  eHash = nh;
  eCap = nextCap;
}

function rehash() {
  cap <<= 1;
  mask = cap - 1;
  table = new Int32Array(cap);
  for (let i = 0; i < distinct; i++) {
    let slot = eHash[i] & mask;
    while (table[slot] !== 0) slot = (slot + 1) & mask;
    table[slot] = i + 1;
  }
}

let i = 0;
while (i < n) {
  while (i < n && (buf[i] < 97 || buf[i] > 122)) i++;
  if (i >= n) break;
  const start = i;
  let h = 2166136261 | 0;
  while (i < n) {
    const b = buf[i];
    if (b < 97 || b > 122) break;
    h = Math.imul(h ^ b, 16777619);
    i++;
  }
  const len = i - start;
  // Finalize mix so long words sharing prefixes disperse cleanly.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;

  let slot = h & mask;
  while (true) {
    const entryPlusOne = table[slot];
    if (entryPlusOne === 0) {
      if (distinct === eCap) growEntries();
      const idx = distinct++;
      eStart[idx] = start;
      eLen[idx] = len;
      eCount[idx] = 1;
      eHash[idx] = h;
      table[slot] = idx + 1;
      if (distinct * 2 >= cap) rehash();
      break;
    }
    const idx = entryPlusOne - 1;
    if (eHash[idx] === h && eLen[idx] === len) {
      const s = eStart[idx];
      let eq = true;
      for (let k = 0; k < len; k++) {
        if (buf[s + k] !== buf[start + k]) {
          eq = false;
          break;
        }
      }
      if (eq) {
        eCount[idx]++;
        break;
      }
    }
    slot = (slot + 1) & mask;
  }
}

function cmpBytes(a, b) {
  const sa = eStart[a];
  const la = eLen[a];
  const sb = eStart[b];
  const lb = eLen[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d !== 0) return d;
  }
  return la - lb;
}

const outLines = [];
if (distinct > 0) {
  const k = Math.min(10, distinct);
  const topCounts = new Int32Array(k); // ascending: topCounts[0] is k-th largest
  for (let idx = 0; idx < distinct; idx++) {
    const c = eCount[idx];
    if (c > topCounts[0]) {
      let pos = 0;
      while (pos + 1 < k && topCounts[pos + 1] < c) {
        topCounts[pos] = topCounts[pos + 1];
        pos++;
      }
      topCounts[pos] = c;
    }
  }
  const minCount = topCounts[0];

  const above = [];
  for (let idx = 0; idx < distinct; idx++) {
    if (eCount[idx] > minCount) above.push(idx);
  }
  above.sort((a, b) => eCount[b] - eCount[a] || cmpBytes(a, b));

  const need = k - above.length;
  const tiedBest = [];
  if (need > 0) {
    for (let idx = 0; idx < distinct; idx++) {
      if (eCount[idx] !== minCount) continue;
      if (tiedBest.length < need) {
        tiedBest.push(idx);
        let p = tiedBest.length - 1;
        while (p > 0 && cmpBytes(tiedBest[p], tiedBest[p - 1]) < 0) {
          const tmp = tiedBest[p - 1];
          tiedBest[p - 1] = tiedBest[p];
          tiedBest[p] = tmp;
          p--;
        }
      } else if (cmpBytes(idx, tiedBest[need - 1]) < 0) {
        tiedBest[need - 1] = idx;
        let p = need - 1;
        while (p > 0 && cmpBytes(tiedBest[p], tiedBest[p - 1]) < 0) {
          const tmp = tiedBest[p - 1];
          tiedBest[p - 1] = tiedBest[p];
          tiedBest[p] = tmp;
          p--;
        }
      }
    }
  }

  const chosen = [...above, ...tiedBest];
  for (let j = 0; j < chosen.length; j++) {
    const idx = chosen[j];
    const word = buf.toString("latin1", eStart[idx], eStart[idx] + eLen[idx]);
    outLines.push(`${word} ${eCount[idx]}`);
  }
}

const outPath = `${outDir}/${id}.out`;
writeFileSync(outPath, outLines.length ? `${outLines.join("\n")}\n` : "", { encoding: "utf8", mode: 0o644 });
chmodSync(outPath, 0o644);
