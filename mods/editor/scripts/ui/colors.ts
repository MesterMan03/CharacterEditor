import type { Editor } from "../editor/Editor.ts";
import { channels, markings, textures, regions, type Colors } from "../character/catalog.ts";
import { outlines } from "../character/pattern.ts";
import { layerNames } from "../model/recipe.ts";
import type { Widgets } from "./widgets.ts";
import { short } from "./bodyPicker.ts";
import { finishScroll } from "./components.ts";
import { accent, ink, mute } from "./paint.ts";

// Stamps and paint use the same swatch, visible-layer filter and history.
// The underlying coat is a separate editable set of defaults.
export function colorPages(a: Editor, w: Widgets) {
  const { grid, button, box, text, slider, wrap, check, color } = w;
  const { brush: b, palette: p } = a.model;
  const c = a.characters,
    body = c.body;
  const x = a.panelX,
    width = a.panel - x - 22;
  const pages = body ? ["Paint", "Patterns", "Coat"] : ["Paint", "Patterns"];
  if (c.coatPage >= pages.length) c.coatPage = 0;
  const masks = Array.from(textures.values()).filter((t) => t.kind === "mask");
  const preferred = body?.family.split(":")[0] + ":";
  masks.sort((l, r) => Number(r.id.startsWith(preferred)) - Number(l.id.startsWith(preferred)));
  grid(x, 119, width, 29, pages, pages.length, c.coatPage, (i) => {
    c.coatPage = i;
    a.scroll = 0;
    if (i === 1) {
      a.setTool("Solid");
      if (!p.pattern && masks.length) p.pattern = masks[0].id;
    }
  });
  if (!c.coatPage) return false;
  let y = 162 - a.scroll;
  w.bounds(156, 658);
  function title(label: string, note = "") {
    text(label, x, y + 12, 13.6, ink, true);
    if (note) text(short(note, width * 0.52, 11.7), x + width, y + 12, 11.7, mute, false, 1);
    y += 32;
  }
  if (c.coatPage === 1) {
    if (p.faceMask) {
      button(
        x,
        y,
        width,
        28,
        (p.faceMask === "head" ? "Head" : regions[p.faceMask]) + " only · Clear mask ×",
        () => {
          delete p.faceMask;
          delete p.faceSide;
        },
        "on",
      );
      y += 34;
    }
    title("Brush mask", p.pattern ? textures.get(p.pattern)?.name : "Round");
    if (masks.length) {
      const cols = width >= 286 ? 5 : 4;
      const card = (width - 5 * (cols - 1)) / cols;
      // Work in normalized path coordinates, including holes and islands.
      for (let i = 0; i < masks.length; i++) {
        const t = masks[i],
          on = p.pattern === t.id;
        const left = x + (card + 5) * (i % cols),
          top = y + 58 * Math.floor(i / cols);
        if (top + 53 < 156 || top > 658) continue;
        button(
          left,
          top,
          card,
          53,
          (cx, cy, tint) => {
            const paths = outlines(t);
            if (paths.length) w.paths(cx - 12, cy - 20, 24, 24, paths, on ? accent : tint, 1.65);
            text(short(t.name, card - 6, 10.5), cx, cy + 13.5, 10.5, tint, false, 0.5);
          },
          () => {
            p.pattern = t.id;
            a.setTool("Solid");
          },
          on ? "on" : "",
        );
      }
      y += 58 * Math.ceil(masks.length / cols);
    } else y = wrap("Install a mod that provides brush masks.", x, y, width, 12);
    button(
      x,
      y,
      width,
      27,
      "Use round brush",
      () => {
        p.pattern = "";
        c.coatPage = 0;
        a.scroll = 0;
      },
      "plain",
    );
    y += 34;
    color(x, y, width, "Pigment", p.pigment, (v) => (p.pigment = v));
    y += 36;
    w.radius(x, y, width, b);
    y += 30;
    slider(x, y, width, "Angle", p.angle ?? 0, -180, 180, (v) => (p.angle = v), "°");
    y += 30;
    slider(
      x,
      y,
      width,
      "Spacing",
      p.spacing ?? 0,
      0,
      60,
      (v) => (p.spacing = v),
      " cm",
      false,
      p.spacing ? null : "Once",
    );
    y += 30;
    slider(x, y, width, "Strength", b.strength, 1, 100, (v) => (b.strength = v));
    y += 32;
    check(x, y, width * 0.49, "Mirror X", b.mirrorX, (v) => (b.mirrorX = v));
    check(x + width * 0.5, y, width * 0.5, "Pressure", b.pressure, (v) => (b.pressure = v));
    y += 36;
    title("Coat layer");
    y += grid(x, y, width, 28, layerNames, 4, p.coat, (i) => {
      p.coat = i;
      if (!i) a.isolate = false;
    });
    y = wrap(
      p.spacing
        ? "Drag to repeat the stamp. Spacing measures the distance between centers."
        : "Click once to stamp. Increase spacing to repeat as you drag.",
      x,
      y + 7,
      width,
      11.9,
      mute,
    );
  } else if (body) {
    title("Base colors", body.texture ? "Texture active" : "");
    channels.forEach((name, i) => {
      color(x, y, width, name, body.colors[i], (v) => {
        const colors = body.colors.slice() as Colors;
        colors[i] = v;
        c.edit({ colors });
      });
      y += 34;
    });
    y += 12;
    title("Markings");
    y += grid(x, y, width, 28, markings, 3, body.texture ? -1 : body.marking, (i) =>
      c.edit({ marking: i, texture: undefined }),
    );
    y += 11;
    if (!body.texture) {
      const f = body.markingFit ?? {};
      const change = (patch: typeof f) => c.edit({ markingFit: { ...f, ...patch } });
      if (body.marking >= 9) {
        slider(
          x,
          y,
          width,
          "Bib width",
          f.bib ?? 100,
          0,
          180,
          (v) => change({ bib: v }),
          "%",
          true,
        );
        y += 30;
        slider(
          x,
          y,
          width,
          "Sock height",
          f.socks ?? (body.marking === 10 ? 52 : body.marking === 11 ? 44 : 0),
          0,
          100,
          (v) => change({ socks: v }),
          "%",
          true,
        );
        y += 30;
      }
      if (
        [11, 12, 15, 17, 18, 19, 20, 21, 22, 23, 25].includes(body.marking) ||
        ["rings", "bands", "folds"].includes(f.tail ?? "")
      ) {
        slider(
          x,
          y,
          width,
          "Pattern size",
          f.scale ?? 100,
          45,
          210,
          (v) => change({ scale: v }),
          "%",
          true,
        );
        y += 30;
      }
      const tails = ["match", "solid", "tip", "bands", "rings", "dip", "folds", "brush"] as const;
      title("Tail pattern");
      y += grid(
        x,
        y,
        width,
        26,
        ["Match", "Solid", "Tip", "Bands", "Rings", "Dip", "Folds", "Brush"],
        3,
        tails.indexOf(f.tail ?? "match"),
        (i) => change({ tail: tails[i] }),
      );
      y += 9;
    }
    const fabrics = Array.from(textures.values()).filter((t) => t.kind === "coat");
    if (fabrics.length) {
      title("Fabric", "Replaces base markings");
      const choices = ["Off", ...fabrics.map((t) => short(t.name, width / 2 - 14, 12))];
      y += grid(
        x,
        y,
        width,
        29,
        choices,
        2,
        fabrics.findIndex((t) => t.id === body.texture) + 1,
        (i) => c.edit({ texture: fabrics[i - 1]?.id }),
      );
    }
    if (body.stamps.length) {
      y += 11;
      button(x, y, width, 28, "Clear generated patterns", () => c.edit({ stamps: [] }));
      y += 37;
    }
    box(x, y + 9, width, 1, ink, 0, 0, 0.1);
    y = wrap(
      "Paint stays over these colors. Use Restore in Paint to reveal the base coat again.",
      x,
      y + 21,
      width,
      11.9,
      mute,
    );
  }
  finishScroll(a, w, y, 156);
  return true;
}
