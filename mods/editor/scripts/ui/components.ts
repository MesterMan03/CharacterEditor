import type { Editor } from "../editor/Editor.ts";
import {
  choices,
  faceOptions,
  expressions,
  familyName,
  labels,
  models,
  option,
  paired,
  parts,
  type FaceFeature,
  type Part,
} from "../character/catalog.ts";
import { clamp } from "../math.ts";
import type { Widgets } from "./widgets.ts";
import { accent, bar, ink, mute } from "./paint.ts";
import { short } from "./bodyPicker.ts";

export function finishScroll(a: Editor, w: Widgets, y: number, top = 151) {
  w.bounds();
  const h = 658 - top;
  a.maxScroll = Math.max(0, y + a.scroll + 13 - 658);
  if (a.scroll > a.maxScroll) {
    a.scroll = a.maxScroll;
    a.reflow = true;
  }
  if (a.maxScroll) {
    const thumb = (h * h) / (h + a.maxScroll);
    w.box(a.panel - 9, top + (a.scroll / a.maxScroll) * (h - thumb), 3, thumb, accent, 2, 0, 0.38);
    w.hit(
      a.panel - 16,
      top,
      16,
      h,
      (_, v) => (a.scroll = clamp((v - top - thumb / 2) / (h - thumb)) * a.maxScroll),
      true,
    );
  }
}
export function anatomyTabs(a: Editor, w: Widgets) {
  const x = a.panelX,
    width = a.panel - x - 22;
  const labels = a.characters.suit
    ? ["Parts", "Face", "Sculpt", "Extras"]
    : ["Parts", "Sculpt", "Extras"];
  const ids = a.characters.suit ? [0, 1, 2, 3] : [0, 2, 3];
  const size = width / labels.length;
  for (const [i, name] of labels.entries()) {
    const id = ids[i],
      left = x + i * size;
    const hot = w.hit(left, 104, size, 40, () => a.setSection(id));
    const on = id === a.section;
    w.text(name, left + size * 0.5, 124, 14, on || hot ? ink : mute, on, 0.5);
    if (on) {
      w.box(left + 8, 138, size - 16, 9, accent, 5, 0, 0.08);
      w.box(left + 9, 142, size - 18, 2.5, accent, 2);
    }
  }
  w.box(x, 145, width, 1, ink, 0, 0, 0.14);
}
export function components(a: Editor, w: Widgets) {
  const b = a.body!,
    c = a.characters;
  const { text, box, button, grid, color, check, slider, hit, wrap } = w;
  const x = a.panelX,
    width = a.panel - x - 22,
    end = x + width;
  w.bounds(151, 658);
  let y = 163 - a.scroll;
  const title = (s: string, hint = "") => {
    text(s, x + 1, y + 11, 13.5, ink, true);
    if (hint) text(short(hint, width * 0.54, 11.5), end, y + 11, 11.5, mute, false, 1);
    y += 31;
  };
  const rule = () => {
    box(x, y + 5, width, 1, ink, 0, 0, 0.1);
    y += 18;
  };
  const page = (index: number, count: number, set: (v: number) => void) => {
    if (count < 2) return;
    const n = 52;
    const py = y;
    button(x, py, n, 25, "‹", index > 0 ? () => set(index - 1) : null, "plain", 18);
    text(index + 1 + "   /   " + count, x + width / 2, y + 12, 11, mute, false, 0.5);
    button(end - n, py, n, 25, "›", index < count - 1 ? () => set(index + 1) : null, "plain", 18);
    y += 31;
  };
  if (!a.section) {
    title("Body parts", "Or click the model");
    const names = parts.map((p) => labels[p]);
    y +=
      grid(
        x,
        y,
        width,
        29,
        names,
        3,
        parts.indexOf(c.part),
        (i) => {
          c.part = parts[i];
          c.group = 0;
          a.scroll = 0;
        },
        4,
      ) + 4;
    if (paired(c.part)) {
      const bw = (width - 114) / 2;
      for (const [i, side] of ([1, -1] as const).entries())
        button(
          x + i * (bw + 4),
          y,
          bw,
          26,
          i ? "Right" : "Left",
          () => (c.side = side),
          c.side === side ? "on" : "",
        );
      check(end - 94, y + 1, 94, "Link pair", c.link, (v) => (c.link = v));
      y += 34;
    }
    const leg = (["thigh", "shin", "foot"] as Part[]).includes(c.part);
    if (leg) {
      y += grid(
        x,
        y,
        width,
        29,
        ["Plantigrade", "Digitigrade"],
        2,
        ["plantigrade", "digitigrade"].indexOf(c.profile.stance ?? ""),
        (i) => c.stance(i ? "digitigrade" : "plantigrade"),
      );
    }
    rule();
    const all = choices(b.family, c.part);
    title(labels[c.part], short(c.profile.name, width * 0.5));
    const pages = Math.ceil(all.length / 6);
    c.group = Math.min(c.group, pages - 1);
    const row = all.slice(c.group * 6, c.group * 6 + 6);
    const card = (width - 6) / 2;
    for (const [i, id] of row.entries()) {
      const sx = x + (i % 2) * (card + 6),
        sy = y + Math.floor(i / 2) * 47;
      const profile = option(c.part, id),
        on = c.selection.style === id;
      const hot = hit(sx, sy, card, 42, () => c.choose(id));
      box(sx, sy, card, 42, on ? "#5e516f" : hot ? "#454152" : "#373441", 7);
      if (on) box(sx, sy, card, 42, accent, 7, 1, 0.64);
      text(short(profile.name, card - 20, 12.4), sx + 10, sy + 13.5, 12.4, on ? ink : mute, on);
      text(
        short(familyName(profile.family), card * 0.65, 10),
        sx + 10,
        sy + 30,
        10,
        on ? accent : "#aaa3be",
      );
      if (profile.pile) text(profile.pile + " mm", sx + card - 8, sy + 30, 10, mute, false, 1);
    }
    y += 47 * Math.ceil(row.length / 2);
    page(c.group, pages, (i) => (c.group = i));
    const actual = c.profile,
      base = option(c.part, c.selection.style);
    if (base.width) {
      const range = (field: "width" | "length" | "pile", name: string) => {
        const n = actual[field],
          mm = field === "pile",
          units = mm ? " mm" : " cm",
          q = mm ? 1 : 10;
        slider(
          x,
          y,
          width,
          name,
          n * q,
          mm ? 0 : Math.ceil(base[field] * 0.65 * q),
          mm ? 120 : Math.floor(base[field] * 1.4 * q),
          (v) => c.update({ [field]: v / q }),
          units,
          true,
          Number(n.toFixed(1)) + units,
        );
        y += 29;
      };
      range("width", "Width");
      range("length", c.part === "head" || c.part === "chest" ? "Height" : "Length");
      range("pile", "Fur length");
      button(x, y, width, 26, "Reset proportions", () => c.choose(c.selection.style), "plain", 12);
      y += 34;
    }
    rule();
    button(
      x,
      y,
      width,
      35,
      "Randomize " + short(familyName(b.family), width - 108),
      () => c.shuffle(),
      "on",
      13,
    );
    y += 45;
    if (b.seed) {
      text("Seed " + b.seed, x + 3, y + 12, 12, mute);
      button(end - 102, y, 102, 26, "Replay seed", () => c.shuffle(b.seed), "plain", 12);
      y += 34;
    }
    y = wrap(
      "Sculpt and dye across seams. Swapping parts keeps your brush edits.",
      x + 2,
      y + 8,
      width - 5,
      12,
    );
  } else if (a.section === 1) {
    title("Expression", "Fixed suit head");
    y += grid(
      x,
      y,
      width,
      29,
      expressions,
      width < 305 ? 3 : 4,
      b.face.expression,
      (i) => c.face({ expression: i }),
      4,
    );
    rule();
    const names = {
      ears: "Ears",
      eyes: "Eyes",
      brows: "Eyebrows",
      muzzle: "Muzzle",
      nose: "Nose",
      mouth: "Mouth",
      fringe: "Forelock",
      cheeks: "Cheeks",
    };
    const keys = [
      "eyes",
      "brows",
      "muzzle",
      "nose",
      "mouth",
      "ears",
      "cheeks",
      "fringe",
    ] as FaceFeature[];
    for (const key of keys) {
      const options = faceOptions[key],
        now = b.face[key];
      text(names[key], x + 1, y + 16, 13, mute);
      const shift = (delta: number) =>
        c.face({ [key]: (now + delta + options.length) % options.length });
      box(x + 84, y, width - 84, 33, bar, 6, 0, 0.72);
      button(x + 85, y + 1, 32, 31, "‹", () => shift(-1), "plain", 19);
      button(end - 33, y + 1, 32, 31, "›", () => shift(1), "plain", 19);
      button(x + 119, y + 1, width - 154, 31, options[now], () => shift(1), "plain", 12.5);
      y += 40;
      if (key === "eyes") {
        color(x + 1, y, width - 1, "Iris color", b.face.iris, (v) => c.face({ iris: v }));
        y += 40;
      }
    }
    if (option("head", b.parts.head.style).pattern) {
      for (const [key, label] of [
        ["cheekDepth", "Cheeks Z"],
        ["muzzleDepth", "Snout depth"],
        ["muzzleWidth", "Snout width"],
      ] as const) {
        w.slider(
          x,
          y,
          width,
          label,
          b.face[key] ?? 0,
          -35,
          35,
          (v) => c.face({ [key]: v }),
          " mm",
          true,
        );
        y += 32;
      }
    }
    y = wrap("Pick a mood first. Each feature can be changed separately.", x, y + 8, width, 12);
  } else {
    title("Add an attachment", c.placing ? "Click to place" : "Pin to the surface");
    const options = [...models.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (options.length)
      y += grid(
        x,
        y,
        width,
        29,
        options.map((t) => short(t.name, (width - 14) / 3 - 9, 12)),
        3,
        options.findIndex((t) => t.id === c.placing),
        (i) => {
          const id = options[i].id;
          c.placing = c.placing === id ? "" : id;
          c.moving = false;
        },
      );
    else y = wrap("No attachments installed.", x, y + 10, width);
    y = wrap(
      c.placing || c.moving
        ? "Click or drag on the body. Esc cancels placement."
        : "Drag an attached item to move it. Right drag rotates the view.",
      x,
      y + 12,
      width,
      12,
    );
    rule();
    title("On the body", String(b.attachments.length));
    if (b.attachments.length) {
      const index = clamp(c.item, 0, b.attachments.length - 1);
      c.item = index;
      const t = c.accessory!;
      const label = models.get(t.kind)!.name;
      button(
        x,
        y,
        32,
        31,
        "‹",
        () => {
          c.item = (index + b.attachments.length - 1) % b.attachments.length;
          c.cancel();
        },
        "",
        18,
      );
      text(
        index + 1 + "   " + short(label, width - 115, 13),
        x + width / 2,
        y + 16,
        13,
        ink,
        true,
        0.5,
      );
      button(
        end - 32,
        y,
        32,
        31,
        "›",
        () => {
          c.item = (index + 1) % b.attachments.length;
          c.cancel();
        },
        "",
        18,
      );
      y += 39;
      const bw = (width - 12) / 3;
      button(
        x,
        y,
        bw,
        28,
        "Move",
        () => {
          c.placing = "";
          c.moving = !c.moving;
        },
        c.moving ? "on" : "",
      );
      button(x + bw + 6, y, bw, 28, "Flip", () => c.adjust({ flip: !t.flip }), t.flip ? "on" : "");
      button(end - bw, y, bw, 28, "Remove", () => c.remove());
      y += 38;
      slider(x, y, width, "Size", t.size, 1, 70, (v) => c.adjust({ size: v }), " cm", true);
      y += 30;
      slider(x, y, width, "Rotation", t.roll, -180, 180, (v) => c.adjust({ roll: v }), "°", true);
      y += 30;
      slider(
        x,
        y,
        width,
        "Lift",
        t.lift * 10,
        -40,
        160,
        (v) => c.adjust({ lift: v / 10 }),
        " mm",
        true,
      );
      y += 30;
      color(x, y, width, "Tint", t.color, (v) => c.adjust({ color: v }));
      y += 40;
    } else y = wrap("Pick an item above, then click where it belongs.", x, y + 8, width, 12);
  }
  finishScroll(a, w, y);
}
