/**
 * Minimal AES-128 block cipher + CTR mode with LITTLE-ENDIAN counter
 * (as used by Victron Instant Readout). Pure TS, zero deps — works in
 * WebView, Node, and native Capacitor contexts alike.
 */

const SBOX = new Uint8Array(256);
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

// build S-box
(() => {
  const inv = new Uint8Array(256);
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    inv[p] = q;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 1; i < 256; i++) {
    let x = inv[i];
    x = x ^ ((x << 1) | (x >> 7)) ^ ((x << 2) | (x >> 6)) ^ ((x << 3) | (x >> 5)) ^ ((x << 4) | (x >> 4));
    SBOX[i] = (x ^ 0x63) & 0xff;
  }
})();

const xtime = (x: number): number => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;

function expandKey(key: Uint8Array): Uint8Array {
  if (key.length !== 16) throw new Error('AES-128 requires a 16-byte key');
  const w = new Uint8Array(176);
  w.set(key);
  for (let i = 16, r = 0; i < 176; i += 4) {
    const t = w.subarray(i - 4, i).slice();
    if (i % 16 === 0) {
      const tmp = t[0];
      t[0] = SBOX[t[1]] ^ RCON[r++]; t[1] = SBOX[t[2]]; t[2] = SBOX[t[3]]; t[3] = SBOX[tmp];
    }
    for (let j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
  }
  return w;
}

function encryptBlock(block: Uint8Array, w: Uint8Array): Uint8Array {
  const s = block.slice();
  const addKey = (round: number) => { for (let i = 0; i < 16; i++) s[i] ^= w[round * 16 + i]; };
  const subShift = () => {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    let t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[3]; s[3] = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = t;
  };
  addKey(0);
  for (let round = 1; round <= 9; round++) {
    subShift();
    for (let c = 0; c < 4; c++) {
      const i = c * 4;
      const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
      const h = a0 ^ a1 ^ a2 ^ a3;
      s[i] ^= h ^ xtime(a0 ^ a1);
      s[i + 1] ^= h ^ xtime(a1 ^ a2);
      s[i + 2] ^= h ^ xtime(a2 ^ a3);
      s[i + 3] ^= h ^ xtime(a3 ^ a0);
    }
    addKey(round);
  }
  subShift();
  addKey(10);
  return s;
}

/** AES-128-CTR with 128-bit little-endian counter (Victron style). */
export function aes128CtrLittleEndian(key: Uint8Array, initialCounter: number, data: Uint8Array): Uint8Array {
  const w = expandKey(key);
  const counter = new Uint8Array(16);
  counter[0] = initialCounter & 0xff;
  counter[1] = (initialCounter >> 8) & 0xff;
  const out = new Uint8Array(data.length);
  for (let off = 0; off < data.length; off += 16) {
    const ks = encryptBlock(counter, w);
    for (let i = 0; i < 16 && off + i < data.length; i++) out[off + i] = data[off + i] ^ ks[i];
    for (let i = 0; i < 16; i++) { counter[i] = (counter[i] + 1) & 0xff; if (counter[i]) break; } // LE increment
  }
  return out;
}
