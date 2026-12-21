import { check } from "./rules.ts";

// Offsets count UTF-16 code units, as used by JS slice. One valid string
// needs at most three UTF-8 bytes per unit. Never split a surrogate pair.
export const pieceSize = 48 * 1024;
export const recipeLimit = 12 * 1024 * 1024;
export const maxOutstanding = 6;
export type Receipt = { model: number; offset: number };
export type Piece = Receipt & { total: number; content: string };

export function receipt(p: Piece): Receipt {
  return { model: p.model, offset: p.offset + p.content.length };
}

// A send promise only confirms entry into the engine's queue. Give each
// receiver its own credit window, including during initial character upload
// when no regular drive or scene messages are flowing yet.
export class Transfer {
  private sent = 0;
  private seen = 0;
  private outstanding: number[] = [];
  constructor(
    readonly model: number,
    private readonly content: string,
  ) {
    check(content.length > 0 && content.length <= recipeLimit, "Character is too large to share");
  }
  get progress() {
    return this.seen / this.content.length;
  }
  get done() {
    return this.seen === this.content.length;
  }
  next(): Piece | undefined {
    const total = this.content.length;
    if (this.sent === total || this.outstanding.length >= maxOutstanding) return;
    const offset = this.sent;
    let end = Math.min(total, offset + pieceSize);
    if (
      end < total &&
      this.content.charCodeAt(end - 1) >= 0xd800 &&
      this.content.charCodeAt(end - 1) <= 0xdbff
    )
      end--;
    this.sent = end;
    this.outstanding.push(end);
    return { model: this.model, offset, total, content: this.content.slice(offset, end) };
  }
  confirm(r: Receipt) {
    check(
      r.model === this.model && this.outstanding.length && r.offset === this.outstanding[0],
      "Invalid character acknowledgement",
    );
    this.seen = this.outstanding.shift()!;
  }
}

export class Incoming {
  private size = 0;
  private total = 0;
  private id = 0;
  private parts: string[] = [];
  get progress() {
    return this.total ? this.size / this.total : 0;
  }
  take(p: Piece) {
    if (!this.size) {
      this.id = p.model;
      this.total = p.total;
    }
    const end = p.offset + p.content.length;
    check(
      p.model === this.id &&
        p.total === this.total &&
        p.total <= recipeLimit &&
        p.offset === this.size &&
        end <= p.total &&
        p.content.length > 0 &&
        p.content.length <= pieceSize &&
        (end === p.total || p.content.length >= pieceSize - 1),
      "Out-of-order character data",
    );
    this.size = end;
    this.parts.push(p.content);
    if (end !== this.total) return;
    const text = this.parts.join("");
    this.parts = [];
    this.size = this.total = 0;
    return text;
  }
}
