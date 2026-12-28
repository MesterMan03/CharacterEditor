import { previewGrid, previewPage } from "./previews.ts";
import { faceControls } from "./faceControls.ts";
import { proportions } from "./proportions.ts";
import type { Editor } from "../editor/Editor.ts";
import {
  channels,
  choices,
  dimensionRange,
  familyName,
  labels,
  models,
  option,
  paired,
  parts,
  type Part,
} from "../character/catalog.ts";
import { clamp } from "../math.ts";
import type { Widgets } from "./widgets.ts";
import { accent, ink, mute, measure } from "./paint.ts";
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
    ? ["Parts", "Shape", "Face", "Sculpt", "Extras"]
    : ["Parts", "Shape", "Sculpt", "Extras"];
  const ids = a.characters.suit ? [0, 4, 1, 2, 3] : [0, 4, 2, 3];
  const size = width / labels.length;
  for (const [i, name] of labels.entries()) {
    const id = ids[i],
      left = x + i * size;
    const hot = w.hit(left, 104, size, 40, () => a.setSection(id));
    const on = id === a.section;
    w.text(name, left + size * 0.5, 124, width < 310 ? 12 : 14, on || hot ? ink : mute, on, 0.5);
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
  if (a.section === 4) return finishScroll(a, w, proportions(a, w, x, y, width));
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
          c.group = -1;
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
          () => {
            c.side = side;
            c.group = -1;
          },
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
        (i) => {
          c.stance(i ? "digitigrade" : "plantigrade");
          c.group = -1;
        },
      );
    }
    rule();
    const all = choices(b.family, c.part);
    const pages = Math.ceil(all.length / 6);
    if (c.group < 0) c.group = Math.max(0, Math.floor(all.indexOf(c.selection.style) / 6));
    c.group = Math.min(c.group, Math.max(0, pages - 1));
    const label = labels[c.part];
    const hint = c.profile.name + (c.profile.pile ? " · " + c.profile.pile + " mm" : "");
    const reserve = pages > 1 ? 102 : 0;
    text(label, x + 1, y + 11, 13.5, ink, true);
    const space = width - reserve - measure(label, 13.5, true) - 16;
    text(short(hint, space, 11.5), end - reserve, y + 11, 11.5, mute, false, 1);
    if (pages > 1) previewPage(w, end - 96, y - 2, 96, c.group, pages, (i) => (c.group = i));
    y += 31;
    const row = all.slice(c.group * 6, c.group * 6 + 6);
    const pictures = previewGrid(
      a,
      w,
      x,
      y,
      width,
      row.map((id) => ({
        option: { kind: "part" as const, part: c.part, style: id, side: c.side, link: c.link },
        name: option(c.part, id).name,
      })),
      row.indexOf(c.selection.style),
      (i) => c.choose(row[i]),
    );
    if (pictures) y += pictures;
    else {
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
    }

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
          mm ? 0 : Math.round(dimensionRange(base[field])[0] * q),
          mm ? 120 : Math.round(dimensionRange(base[field])[1] * q),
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
      rule();
      title("Fabric", "Below brush paint");
      y +=
        grid(
          x,
          y,
          width,
          26,
          ["Pattern", ...channels],
          3,
          (c.selection.fabricColor ?? -1) + 1,
          (i) => c.update({ fabricColor: i === 0 ? undefined : i - 1 }),
          4,
        ) + 6;
      const q = actual.paw;
      if (q) {
        const fan = q.kind === "fan",
          hoof = q.kind === "split";
        const update = (patch: NonNullable<typeof c.selection.paw>) =>
          c.update({ paw: { ...c.selection.paw, ...patch } });
        rule();
        title(
          fan ? "Fan" : hoof ? "Hoof" : c.part === "foot" ? "Toes" : "Fingers",
          c.link ? "Both sides" : "One side",
        );
        if (q.kind) {
          slider(
            x,
            y,
            width,
            fan ? "Feathers" : hoof ? "Lobes" : "Digits",
            q.digits ?? 3,
            2,
            hoof ? 4 : 7,
            (v) => update({ digits: v }),
            "",
            true,
          );
          y += 30;
          slider(
            x,
            y,
            width,
            "Spread",
            q.spread ?? 100,
            50,
            175,
            (v) => update({ spread: v }),
            "%",
            true,
          );
          y += 30;
          if (!fan && !hoof) {
            if (c.part === "foot") {
              w.check(x, y, width, "Outdoor sole", q.outsole ?? false, (outsole) =>
                update({ outsole }),
              );
              y += 30;
            }
            slider(
              x,
              y,
              width,
              "Pads",
              q.pads ?? 100,
              0,
              145,
              (v) => update({ pads: v }),
              "%",
              true,
            );
            y += 30;
          }
        }
        if (!fan && !hoof) {
          if (c.part === "hand") {
            slider(
              x,
              y,
              width,
              "Finger curl",
              Math.round((q.curl ?? (q.kind ? 0.48 : 1)) * 100),
              0,
              160,
              (v) => update({ curl: v / 100 }),
              "%",
              true,
            );
            y += 30;
          }
          if (q.kind) {
            const n = q.digits ?? 3,
              i = Math.min(n - 1, c.finger);
            y +=
              grid(
                x,
                y,
                width,
                25,
                Array.from({ length: n }, (_, i) => String(i + 1)),
                n,
                i,
                (j) => (c.finger = j),
                3,
              ) + 4;
            const label = (c.part === "foot" ? "Toe " : "Finger ") + (i + 1);
            slider(
              x,
              y,
              width,
              label + " length",
              q.lengths?.[i] ?? 100,
              65,
              155,
              (v) => {
                const lengths = Array.from(
                  { length: Math.max(n, q.lengths?.length ?? 0) },
                  (_, j) => (j === i ? v : (q.lengths?.[j] ?? 100)),
                );
                update({ lengths: lengths.some((v) => v !== 100) ? lengths : undefined });
              },
              "%",
              true,
            );
            y += 30;
            if (c.part === "hand") {
              slider(
                x,
                y,
                width,
                label + " curl offset",
                Math.round(100 * (q.curls?.[i] ?? 0)),
                -160,
                160,
                (v) => {
                  const curls = Array.from({ length: Math.max(n, q.curls?.length ?? 0) }, (_, j) =>
                    j === i ? v / 100 : (q.curls?.[j] ?? 0),
                  );
                  update({ curls: curls.some(Boolean) ? curls : undefined });
                },
                "%",
                true,
              );
              y += 30;
            }
            if (q.pads !== 0) {
              color(x, y, width, "Pad color", q.padColor ?? b.colors[4], (v) =>
                update({ padColor: v }),
              );
              y += 34;
              if (q.padColor) {
                button(
                  x,
                  y,
                  width,
                  25,
                  "Match palette",
                  () => update({ padColor: undefined }),
                  "plain",
                  12,
                );
                y += 30;
              }
            }
          }
          slider(
            x,
            y,
            width,
            "Claw length",
            q.clawMm,
            0,
            60,
            (v) => update({ clawMm: v }),
            " mm",
            true,
          );
          y += 30;
        }
        if ((!fan && q.clawMm) || hoof) {
          color(x, y, width, hoof ? "Horn" : "Claws", q.claw, (v) => update({ claw: v }));
          y += 34;
        }
        title("Tip color", "Follows the palette");
        y +=
          grid(
            x,
            y,
            width,
            26,
            [hoof ? "Horn" : "Match", ...channels],
            3,
            (q.contrast ?? -1) + 1,
            (i) => update({ contrast: i - 1 }),
            4,
          ) + 6;
      }
      button(
        x,
        y,
        width,
        26,
        q ? "Reset part" : "Reset proportions",
        () => c.choose(c.selection.style),
        "plain",
        12,
      );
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
    y = faceControls(a, w, x, y, width);
  } else {
    title("Add an attachment", c.placing ? "Click to place" : "Pin to the surface");
    const sections = [
      ["Bow", "Bell", "Glasses", "Beads", "Ring", "Blossom", "Heart", "Moon", "Star"],
      [
        "Antler",
        "Branch",
        "Horn",
        "Spiral",
        "Sweep",
        "Spur",
        "Rod",
        "Feelers",
        "Antenna",
        "Sprout",
        "Tuft",
      ],
      ["Fan", "Feather", "Fin", "Fluke", "Sickle", "Fork", "Wing", "Vaned", "Sail"],
      ["Flare", "Plate", "Port", "Spine", "Ridge"],
    ];
    const all = [...models.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    const groups = ["Details", "Crown", "Wings", "Shell", "Other"]
      .map((label, i) => ({
        label,
        items: all.filter((m) =>
          i === 4
            ? !sections.some((g) => g.includes(m.shape ?? ""))
            : sections[i].includes(m.shape ?? ""),
        ),
      }))
      .filter((group) => group.items.length);
    c.accessoryGroup = Math.min(c.accessoryGroup, Math.max(0, groups.length - 1));
    if (groups.length > 1)
      y +=
        grid(
          x,
          y,
          width,
          26,
          groups.map((s) => s.label),
          Math.min(4, groups.length),
          c.accessoryGroup,
          (i) => {
            c.accessoryGroup = i;
            c.cancel();
            a.scroll = 0;
          },
          4,
        ) + 5;
    const options = groups[c.accessoryGroup]?.items ?? [];
    if (options.length) {
      const on = options.findIndex((t) => t.id === c.placing);
      const choose = (i: number) => {
        const id = options[i].id;
        c.placing = c.placing === id ? "" : id;
        c.moving = false;
      };
      y +=
        previewGrid(
          a,
          w,
          x,
          y,
          width,
          options.map((t) => ({ option: { kind: "extra" as const, id: t.id }, name: t.name })),
          on,
          choose,
        ) ||
        grid(
          x,
          y,
          width,
          29,
          options.map((t) => short(t.name, (width - 14) / 3 - 9, 12)),
          3,
          on,
          choose,
        );
    } else y = wrap("No attachments installed.", x, y + 10, width);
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
      const selected = models.get(t.kind)!;
      const label = selected.name;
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
      check(x, y, width - 110, "Mirror pair", !!t.pair, (v) => c.adjust({ pair: v }));
      button(end - 98, y, 98, 25, "Duplicate", () => {
        const copy = { ...t, pair: false };
        if (!c.edit({ attachments: [...b.attachments, copy] })) return;
        c.item = b.attachments.length;
        c.moving = true;
        c.placing = "";
      });
      y += 32;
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
      check(x, y, width, "Align to body axes", !!t.upright, (v) => c.adjust({ upright: v }));
      y += 30;
      for (const [key, label] of [
        ["pitch", "Tilt"],
        ["yaw", "Turn"],
        ["width", "Width"],
        ["height", "Height"],
        ["depth", "Depth"],
      ] as const) {
        const angle = key === "pitch" || key === "yaw";
        slider(
          x,
          y,
          width,
          label,
          t[key] ?? (angle ? 0 : 100),
          angle ? -180 : 20,
          angle ? 180 : 225,
          (v) => c.adjust({ [key]: v }),
          angle ? "°" : "%",
          true,
        );
        y += 30;
      }
      const art = selected.shape ?? "";
      if (
        [
          "Antenna",
          "Feelers",
          "Fan",
          "Fin",
          "Spiral",
          "Beads",
          "Glasses",
          "Port",
          "Plate",
          "Flare",
          "Sail",
          "Spine",
          "Sweep",
          "Spur",
          "Fluke",
          "Ridge",
          "Rod",
          "Vaned",
          "Sickle",
          "Fork",
          "Branch",
          "Ring",
        ].includes(art)
      ) {
        slider(
          x,
          y,
          width,
          art === "Port"
            ? "Symbol"
            : art === "Glasses"
              ? "Squareness"
              : art === "Ring"
                ? "Gauge"
                : art === "Spiral"
                  ? "Curl"
                  : "Bend",
          t.bend ?? 0,
          -100,
          100,
          (v) => c.adjust({ bend: v }),
          "%",
          true,
        );
        y += 30;
      }
      color(x, y, width, "Tint", t.color, (v) => c.adjust({ color: v }));
      y += 35;
      if (
        [
          "Antenna",
          "Feelers",
          "Fan",
          "Fin",
          "Spiral",
          "Beads",
          "Glasses",
          "Port",
          "Plate",
          "Flare",
          "Sail",
          "Spine",
          "Sweep",
          "Spur",
          "Fluke",
          "Ridge",
          "Rod",
          "Vaned",
          "Sickle",
          "Fork",
          "Branch",
        ].includes(art)
      ) {
        color(x, y, width, "Trim", t.trim ?? t.color, (v) => c.adjust({ trim: v }));
        y += 34;
      }
      button(
        x,
        y,
        width,
        26,
        "Reset shape and color",
        () =>
          c.adjust({
            size: selected.size,
            color: selected.color,
            roll: 0,
            flip: false,
            lift: 0,
            width: undefined,
            height: undefined,
            depth: undefined,
            yaw: undefined,
            pitch: undefined,
            bend: undefined,
            trim: undefined,
          }),
        "plain",
      );
      y += 35;
    } else y = wrap("Pick an item above, then click where it belongs.", x, y + 8, width, 12);
  }
  finishScroll(a, w, y);
}
