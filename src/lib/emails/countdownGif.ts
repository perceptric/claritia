// The Countdown block's picture (docs/transactional-newsletter-v4-plan.md K1): days, hours, minutes and seconds left,
// white on the brand's color, as a GIF of 60 one-second frames that plays once and stops. Made on each load from
// the address alone (/api/countdown/<unix>-<rrggbb>.gif), so nothing is stored. Drawn with a small pixel font and
// written as GIF89a with its LZW compression, in plain code with no image library.

const WIDTH = 480;
const HEIGHT = 120;
export const COUNTDOWN_FRAMES = 60;
const DELAY_CS = 100;
const SCALE = 6;
const LABEL_SCALE = 2;
const GLYPH_W = 5;
const GLYPH_H = 7;
const ADVANCE = GLYPH_W + 1;
const DIGITS_TOP = 22;
const LABEL_GAP = 14;
const MIN_CODE = 2;
const MAX_CODES = 4096;
const MAX_BITS = 12;
const BLOCK = 255;
const BYTE = 8;
const BYTE_MASK = 0xff;
const KEY_SHIFT = 256;
const SECOND_MS = 1000;
const DAY_S = 86_400;
const HOUR_S = 3600;
const MINUTE_S = 60;
const MAX_DAYS = 99;
const TWO = 2;
const HEX_PAIR = 2;
const HEX = 16;
const GREEN_AT = 2;
const BLUE_AT = 4;
const WHITE = 0xff;
const SCREEN_FLAGS = 0x91;
const GCE_FLAGS = 0x04;
const IMAGE = 0x2c;
const EXT = 0x21;
const GCE = 0xf9;
const GCE_SIZE = 4;
const TRAILER = 0x3b;
const BG = 0;
const FG = 1;

/** The pixel font: each glyph is 7 rows of 5 dots, "1" drawn. */
const FONT: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
};

type Canvas = { w: number; h: number; px: Uint8Array };
const canvas = (w: number, h: number): Canvas => ({ w, h, px: new Uint8Array(w * h) });
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function fill(c: Canvas, x: number, y: number, size: number) {
  range(size).forEach((dy) => c.px.fill(FG, (y + dy) * c.w + x, (y + dy) * c.w + x + size));
}

function drawText(c: Canvas, text: string, x: number, y: number, scale: number) {
  [...text].forEach((ch, i) =>
    (FONT[ch] ?? FONT[" "]!).forEach((row, r) => [...row].forEach((dot, col) => dot === "1" && fill(c, x + (i * ADVANCE + col) * scale, y + r * scale, scale))),
  );
}

const textWidth = (text: string, scale: number) => (text.length * ADVANCE - 1) * scale;
const two = (n: number) => String(n).padStart(TWO, "0");

/** "DD:HH:MM:SS" left until a Unix time at a moment. */
export function clockWords(until: number, nowMs: number): string {
  const left = Math.max(0, until - Math.floor(nowMs / SECOND_MS));
  const d = Math.min(MAX_DAYS, Math.floor(left / DAY_S));
  return `${two(d)}:${two(Math.floor((left % DAY_S) / HOUR_S))}:${two(Math.floor((left % HOUR_S) / MINUTE_S))}:${two(left % MINUTE_S)}`;
}

const CLOCK = "00:00:00:00";
const digitsWidth = textWidth(CLOCK, SCALE);
const digitsLeft = Math.floor((WIDTH - digitsWidth) / TWO);
const digitsHeight = GLYPH_H * SCALE;
const LABELS = ["DAYS", "HOURS", "MIN", "SEC"];

function firstFrame(clock: string): Canvas {
  const c = canvas(WIDTH, HEIGHT);
  drawText(c, clock, digitsLeft, DIGITS_TOP, SCALE);
  const pair = (ADVANCE * TWO + ADVANCE) * SCALE;
  LABELS.forEach((label, i) => {
    const center = digitsLeft + i * pair + (textWidth("00", SCALE) >> 1);
    drawText(c, label, center - (textWidth(label, LABEL_SCALE) >> 1), DIGITS_TOP + digitsHeight + LABEL_GAP, LABEL_SCALE);
  });
  return c;
}

function digitsFrame(clock: string): Canvas {
  const c = canvas(digitsWidth, digitsHeight);
  drawText(c, clock, 0, 0, SCALE);
  return c;
}

// LZW, as GIF writes it (variable code size, clear and end codes) -----------------------------------------------------

function lzw(px: Uint8Array): number[] {
  const clear = 1 << MIN_CODE;
  const end = clear + 1;
  const out: number[] = [];
  let acc = 0;
  let accBits = 0;
  let size = MIN_CODE + 1;
  let next = end + 1;
  let table = new Map<number, number>();
  const emit = (code: number) => {
    acc |= code << accBits;
    accBits += size;
    range(Math.floor(accBits / BYTE)).forEach(() => {
      out.push(acc & BYTE_MASK);
      acc >>>= BYTE;
    });
    accBits %= BYTE;
  };
  emit(clear);
  let prefix = px[0] ?? BG;
  px.subarray(1).forEach((k) => {
    const key = prefix * KEY_SHIFT + k;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
      return;
    }
    emit(prefix);
    if (next === MAX_CODES) {
      emit(clear);
      next = end + 1;
      size = MIN_CODE + 1;
      table = new Map();
    } else {
      if (next >= 1 << size && size < MAX_BITS) size += 1;
      table.set(key, next);
      next += 1;
    }
    prefix = k;
  });
  emit(prefix);
  emit(end);
  if (accBits > 0) out.push(acc & BYTE_MASK);
  return out;
}

const u16 = (n: number) => [n & BYTE_MASK, (n >> BYTE) & BYTE_MASK];
const subBlocks = (bytes: number[]) => [...range(Math.ceil(bytes.length / BLOCK)).flatMap((i) => [Math.min(BLOCK, bytes.length - i * BLOCK), ...bytes.slice(i * BLOCK, (i + 1) * BLOCK)]), 0];

function frame(c: Canvas, x: number, y: number): number[] {
  const control = [EXT, GCE, GCE_SIZE, GCE_FLAGS, ...u16(DELAY_CS), 0, 0];
  const descriptor = [IMAGE, ...u16(x), ...u16(y), ...u16(c.w), ...u16(c.h), 0];
  return [...control, ...descriptor, MIN_CODE, ...subBlocks(lzw(c.px))];
}

/** "#1f8a5b" or "1f8a5b" as three numbers. */
const rgb = (hex: string) => [0, GREEN_AT, BLUE_AT].map((at) => parseInt(hex.replace("#", "").slice(at, at + HEX_PAIR), HEX) || 0);

/** The countdown GIF: from now until a Unix time, white on a color. After the time it's one frame of zeros. */
export function countdownGif(until: number, color: string, nowMs: number): Uint8Array {
  const header = [..."GIF89a"].map((ch) => ch.charCodeAt(0));
  const screen = [...u16(WIDTH), ...u16(HEIGHT), SCREEN_FLAGS, BG, 0];
  const palette = [...rgb(color), WHITE, WHITE, WHITE, 0, 0, 0, 0, 0, 0];
  const left = until - Math.floor(nowMs / SECOND_MS);
  const frames = Math.max(1, Math.min(COUNTDOWN_FRAMES, left + 1));
  const rest = range(frames - 1).flatMap((i) => frame(digitsFrame(clockWords(until, nowMs + (i + 1) * SECOND_MS)), digitsLeft, DIGITS_TOP));
  return Uint8Array.from([...header, ...screen, ...palette, ...frame(firstFrame(clockWords(until, nowMs)), 0, 0), ...rest, TRAILER]);
}
