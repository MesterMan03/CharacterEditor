import type { FaceRegion } from "@mods/fur";
import type { Editor } from "../editor/Editor.ts";
import { padDefault } from "../character/backing.ts";
import { signals } from "../character/display.ts";
import {
  dual,
  regions,
  faceOptions,
  expressions,
  faceLimits,
  napFlows,
  openShell,
  option,
  profile,
  type FaceFeature,
} from "../character/catalog.ts";
import { changeFit, faceFit } from "../character/fit.ts";
import { headMesh, isFabric, comb, type HeadMesh } from "../character/head.ts";
import { faceRegion } from "../character/geometry.ts";
import { ink, mute, mint, accent } from "./paint.ts";
import type { Widgets } from "./widgets.ts";

type Survey = { count: number; fabric: number; length: number; color: string };
const surveys = new WeakMap<HeadMesh, Map<string, Survey>>();
function survey(m: HeadMesh) {
  const result = surveys.get(m);
  if (result) return result;
  const map = new Map<string, Survey>();
  for (const p of m.rest) {
    const k = faceRegion.get(p);
    if (!k) continue;
    const id = k + (dual(k) && p[0] < 0 ? -1 : 1);
    let t = map.get(id);
    if (!t) {
      t = { count: 0, fabric: 0, length: 0, color: "#" + p[3].toString(16).padStart(6, "0") };
      map.set(id, t);
    }
    t.count++;
    if (isFabric(p)) {
      t.fabric++;
      t.length += comb(p).mm;
    }
  }
  surveys.set(m, map);
  return map;
}

export function faceControls(a: Editor, w: Widgets, x: number, y: number, width: number) {
  const b = a.body!,
    c = a.characters,
    f = b.face;
  const { text, button, check, grid, color, slider, wrap } = w;
  const end = x + width,
    key = c.feature,
    paired = dual(key);
  const signal = !!f.visor && Object.hasOwn(signals, key);
  const value = faceFit(f, key, c.featureSide);
  const info = survey(headMesh(a.model.surface)!).get(key + (paired ? c.featureSide : 1));
  const all = Object.keys(regions) as FaceRegion[];
  text("Face", x, y + 10, 14, ink, true);
  text("Click and drag a feature", end, y + 10, 12, mute, false, 1);
  y += 28;
  y +=
    grid(
      x,
      y,
      width,
      25,
      all.map((k) => regions[k]),
      3,
      all.indexOf(key),
      (i) => {
        c.feature = all[i];
        c.faceStyles = false;
        a.scroll = 0;
      },
      4,
    ) + 3;
  if (paired) {
    const bw = (width - 111) / 2;
    for (const [i, side] of ([1, -1] as const).entries())
      button(
        x + i * (bw + 4),
        y,
        bw,
        25,
        i ? "Right" : "Left",
        () => (c.featureSide = side),
        c.featureSide === side ? "on" : "",
      );
    check(end - 94, y, 94, "Link pair", c.linkFace, (v) => (c.linkFace = v));
    y += 32;
  }
  if (Object.hasOwn(faceOptions, key)) {
    const k = key as FaceFeature,
      items = signal ? signals[key as keyof typeof signals] : faceOptions[k],
      now = value.form ?? f[k] ?? 0;
    const change = (dir: number) => {
      const next = (now + items.length + dir) % items.length;
      if (paired && !c.linkFace) c.fit({ form: next });
      else if (paired)
        c.edit({
          face: { ...changeFit(f, key, c.featureSide, true, { form: undefined }), [k]: next },
        });
      else c.face({ [k]: next });
    };
    text("Base style", x, y + 14, 12.5, mute);
    button(x + 86, y, 28, 28, "‹", () => change(-1), "", 19);
    button(
      x + 117,
      y,
      width - 148,
      28,
      items[now],
      () => {
        c.faceStyles = !c.faceStyles;
      },
      c.faceStyles ? "on" : "",
      12.5,
    );
    const arrow = c.faceStyles ? -1 : 1;
    w.line(end - 53, y + 14 - 2 * arrow, end - 49, y + 14 + 2 * arrow, mute, 1.3);
    w.line(end - 49, y + 14 + 2 * arrow, end - 45, y + 14 - 2 * arrow, mute, 1.3);
    button(end - 28, y, 28, 28, "›", () => change(1), "", 19);
    y += 36;
    if (c.faceStyles) {
      y +=
        grid(
          x,
          y,
          width,
          26,
          items,
          3,
          now,
          (i) => {
            change(i - now);
            c.faceStyles = false;
          },
          4,
        ) + 6;
    }
  }
  y +=
    grid(x, y, width, 28, ["Shape", "Position", "Coat"], 3, c.facePage, (i) => (c.facePage = i)) +
    3;
  function range(k: keyof typeof faceLimits, label: string, unit = "%", fallback?: number) {
    const [min, max, base] = faceLimits[k];
    slider(
      x,
      y,
      width,
      label,
      value[k] ?? fallback ?? base,
      min,
      max,
      (v) => c.fit({ [k]: v }),
      unit,
      true,
    );
    y += 28;
  }
  function brushLinks(region: FaceRegion | "head") {
    const whole = region === "head";
    const scope = (tab: number) => {
      const palette = a.model.palette;
      palette.faceMask = region;
      palette.faceSide = !whole && paired && !c.linkFace ? c.featureSide : 0;
      a.setTab(tab);
      if (tab === 1) c.coatPage = 0;
      a.say(
        "Brush limited to " +
          (whole ? "the head" : regions[region].toLowerCase()) +
          ". Clear the mask to edit the whole suit.",
      );
    };
    button(x, y, (width - 6) / 2, 28, whole ? "Groom head" : "Groom here", () => scope(0), "on");
    button(
      x + (width + 6) / 2,
      y,
      (width - 6) / 2,
      28,
      whole ? "Dye head" : "Dye here",
      () => scope(1),
      "on",
    );
    y += 34;
  }
  if (!info && (key === "crown" || key === "ruff")) {
    const part = key === "crown" ? "head" : "neck";
    const p = profile(b, part);
    const set = (pile: number | undefined) =>
      c.edit({ parts: { ...b.parts, [part]: { ...b.parts[part], pile } } });
    y =
      wrap(
        "This fabric follows the " +
          part +
          ". Shape it under Parts, or brush it independently here.",
        x,
        y + 8,
        width,
        12,
      ) + 9;
    if (part === "neck" || !f.fur || f.fur === "pattern") {
      slider(x, y, width, "Base pile", p.pile, 0, 120, set, " mm", true);
      y += 31;
      button(x, y, width, 26, "Restore base pile", () => set(undefined), "plain");
      y += 33;
    }
    brushLinks(key);
  } else if (!info) {
    const hint =
      key === "visor"
        ? "Choose a curved screen. Eyes, brows, nose and mouth become independently editable lights. Switch off to restore the soft face."
        : f.visor && ["teeth", "tongue", "forehead", "whiskers", "muzzle"].includes(key)
          ? "The visor covers this part. Switch it off under Visor."
          : key === "tongue"
            ? "Pick Tongue under Mouth to add one."
            : key === "forehead"
              ? "This shape uses the skull for its forehead."
              : "This style has no separate " +
                regions[key].toLowerCase() +
                ". Choose another base style.";
    y = wrap(hint, x + 1, y + 12, width - 4, 12) + 6;
  } else if (c.facePage === 0) {
    range("width", "Width");
    range("height", "Height");
    if (!signal) range("depth", "Depth");
    range("taper", "Taper");
    range("curve", key === "mouth" ? "Corner lift" : "Curve", " mm");
    if (key === "cheeks" || key === "fringe")
      range("padding", "Foam relief", " mm", padDefault(key, value.form ?? f[key]));
    if (key === "visor") {
      range("pixel", "LED pitch", " mm");
      range("hood", "Visor hood");
    }
    if (key === "mouth" && signal) range("lash", "Stroke weight");
    if (key === "ears") {
      range("fold", "Fold", "°");
      range("hinge", "Fold point");
    }
    if (key === "eyes") {
      if (!signal) {
        range("irisSize", "Iris size");
        range("pupil", "Pupil size");
        range("slit", "Pupil oval");
        range("lashes", "Lashes", "");
      }
      range("lid", "Close lids");
      range("slant", "Eye slant");
      range("lash", "Rim weight");
      range("gazeX", "Look across");
      range("gazeY", "Look up");
    }
    if (!openShell(b) && option("head", b.parts.head.style).pattern) {
      for (const [role, id, label] of [
        ["cheeks", "cheekDepth", "Support"],
        ["muzzle", "muzzleDepth", "Bridge reach"],
        ["muzzle", "muzzleWidth", "Bridge width"],
      ] as const) {
        if (key !== role) continue;
        slider(x, y, width, label, f[id] ?? 0, -35, 35, (v) => c.face({ [id]: v }), " mm", true);
        y += 28;
      }
    }
  } else if (c.facePage === 1) {
    range("x", paired ? "Spacing" : "Across", " mm");
    range("y", "Lift", " mm");
    if (!signal) range("z", "Forward", " mm");
    range("roll", "Tilt", "°");
    if (!signal) {
      range("pitch", "Pitch", "°");
      range("yaw", "Turn", "°");
    }
  } else {
    color(
      x,
      y,
      width,
      signal ? "LED color" : key === "eyes" ? "Iris color" : key === "visor" ? "Glass" : "Tint",
      value.color ?? (key === "eyes" || signal ? f.iris : info.color),
      (v) => c.fit({ color: v }),
    );
    y += 35;
    if (key === "visor") {
      color(x, y, width, "Frame", value.inner ?? "#b9c9de", (v) => c.fit({ inner: v }));
      y += 34;
      color(x, y, width, "Gasket", value.patch ?? "#252535", (v) => c.fit({ patch: v }));
      y += 34;
    }
    if (key === "muzzle" && [9, 10, 11, 16].includes(f.muzzle)) {
      if (f.muzzle === 9) {
        color(x, y, width, "Hook tip", value.patch ?? b.colors[2], (v) => c.fit({ patch: v }));
        y += 34;
      }
      color(
        x,
        y,
        width,
        f.muzzle === 16 ? "Muzzle tip" : "Bill base",
        value.inner ?? b.colors[3],
        (v) => c.fit({ inner: v }),
      );
      y += 34;
    }
    if (key === "ears") {
      color(x, y, width, "Lining", value.inner ?? b.colors[1], (v) => c.fit({ inner: v }));
      y += 34;
      if ((value.form ?? f.ears) >= 6) {
        color(x, y, width, "Outer edge", value.patch ?? b.colors[0], (v) => c.fit({ patch: v }));
        y += 34;
        range("coverage", "Lining width");
      }
    }
    if (!signal && (key === "eyes" || key === "forehead")) {
      const name = key === "eyes" ? "Eye patch" : f.forehead ? "Mask" : "Blaze";
      check(x, y, width, name, !!value.patch, (v) =>
        c.fit({ patch: v ? b.colors[key === "eyes" ? 2 : 1] : undefined }),
      );
      y += 30;
      if (value.patch) {
        color(x, y, width, name + " color", value.patch, (v) => c.fit({ patch: v }));
        y += 34;
        range("coverage", name + " size");
      }
    }
    if (info.fabric) {
      range("pile", "Pile length", " mm", Math.round(info.length / info.fabric));
      text("Base comb", x, y + 13, 12.5, mute);
      y += 27;
      y +=
        grid(
          x,
          y,
          width,
          26,
          ["Inherit", "Down", "Out", "Up", "Back"],
          width < 315 ? 3 : 5,
          napFlows.indexOf(value.flow ?? "pattern"),
          (i) => c.fit({ flow: napFlows[i] }),
          4,
        ) + 5;
      brushLinks(key);
      button(x, y, (width - 6) / 2, 26, "Shave panel", () => c.fit({ pile: 0 }));
      button(x + (width + 6) / 2, y, (width - 6) / 2, 26, "Inherit coat", () =>
        c.fit({
          pile: undefined,
          flow: undefined,
          color: undefined,
          inner: undefined,
          patch: undefined,
          coverage: undefined,
        }),
      );
      y += 31;
    } else {
      y = wrap(
        "This inset has a smooth finish. Its tint and shape can be edited independently.",
        x + 1,
        y + 11,
        width - 4,
        12,
      );
    }
  }

  if (info) {
    button(
      x,
      y,
      width,
      26,
      "Reset " + regions[key].toLowerCase() + " adjustments",
      () => {
        c.fit(null);
      },
      "plain",
    );
    y += 34;
  }
  w.box(x, y, width, 1, ink, 0, 0, 0.12);
  y += 20;
  text("Whole head", x, y, 13.3, ink, true);
  text("Base coat", end, y, 11.8, mint, false, 1);
  y += 18;
  const fur = ["pattern", "short", "bare"] as const;
  y += grid(
    x,
    y,
    width,
    27,
    ["Original", "Short", "Bare"],
    3,
    fur.indexOf(f.fur ?? "pattern"),
    (i) => c.face({ fur: fur[i] }),
  );
  y += 6;
  brushLinks("head");
  y =
    wrap(
      "Each base remembers its panel lengths. Short starts at 4 mm. Grow from zero on Bare. Brush edits stay in place.",
      x + 1,
      y + 10,
      width - 4,
      11.8,
    ) + 11;
  text("Expression", x, y, 13, ink, true);
  text(expressions[f.expression], end, y, 12, accent, false, 1);
  y += 18;
  y += grid(
    x,
    y,
    width,
    28,
    expressions,
    width < 310 ? 3 : 4,
    f.expression,
    (i) => c.face({ expression: i }),
    4,
  );
  return y;
}
