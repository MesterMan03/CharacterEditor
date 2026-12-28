import { parseRecipe } from "../model/recipe.ts";
import { beginProportion, nearestSection } from "../ui/proportions.ts";
import { changeFit, faceFit } from "../character/fit.ts";
import { fitRange } from "../character/placement.ts";
import type { BodyPreset, FaceRegion, FaceFit } from "@mods/fur";
import {
  baseOf,
  dual,
  familyName,
  moods,
  newBody,
  profile,
  replacePart,
  setStance,
  socket,
  validateBody,
  type Accessory,
  type Body,
  type Face,
  type Part,
  type Selection,
  type Side,
} from "../character/catalog.ts";
import { detailParts, placedItems } from "../character/appearance.ts";
import { mountPicker, newAccessory } from "../character/accessories.ts";
import { randomBody } from "../character/random.ts";
import { axes, clamp } from "../math.ts";
import { dot } from "../model/sheet.ts";
import type { Editor } from "./Editor.ts";

export class Characters {
  part: Part = "chest";
  side: Side = 1;
  link = true;
  item = -1;
  placing = "";
  moving = false;
  group = -1;
  featured = 0;
  portrait = false;
  showBones = true;
  feature: FaceRegion = "eyes";
  featureSide: Side = 1;
  linkFace = true;
  facePage = 0;
  faceStyles = false;
  faceGroup = 0;
  shapePage = 0;
  sectionIndex = 0;
  poseSide: Side = 1;
  accessoryGroup = 0;
  finger = 0;
  looks = 0;
  coatPage = 0;
  constructor(private readonly editor: Editor) {}
  get body() {
    return this.editor.model.surface.shape.body;
  }
  get suit() {
    return !!this.body && baseOf(this.body.family) === "Fursuit";
  }
  get selection() {
    return this.body!.parts[socket(this.part, this.side)];
  }
  get profile() {
    return profile(this.body!, this.part, this.side);
  }
  get accessory() {
    return this.body?.attachments[this.item];
  }
  reset() {
    const a = this.editor;
    a.meshView = this.body ? 0 : 2;
    a.section = 0;
    a.setTab(4);
    a.crowd = a.scroll = a.inspect = 0;
    a.stop = 0;
    a.spin = a.isolate = false;
    this.feature = "eyes";
    this.featureSide = 1;
    this.linkFace = true;
    this.facePage = 0;
    this.faceStyles = false;
    this.sectionIndex = 0;
    this.shapePage = this.finger = this.accessoryGroup = 0;
    this.item = -1;
    this.part = "chest";
    this.side = 1;
    this.link = true;
    this.group = -1;
    this.faceGroup = this.coatPage = this.looks = 0;
    this.placing = "";
    this.moving = this.portrait = false;
  }
  create(family: string, preset?: BodyPreset) {
    const a = this.editor;
    a.replace(() => {
      const make = function* () {
        if (preset?.project) {
          const file = parseRecipe(preset.project);
          if (file.format !== "whatever-character" || file.sheet?.body?.family !== family)
            throw Error("The starter file belongs to a different collection");
          yield;
          yield* a.model.loadSteps(file, a.guideBatch);
          yield;
          return;
        }
        const b = newBody(family, preset);
        validateBody(b);
        yield;
        yield* a.model.characterSteps(b, false, a.guideBatch);
        yield;
      };
      a.defer(make(), "Fitting components", () => {
        this.reset();
        a.customName = preset?.name ?? familyName(family);
        a.camera(preset?.face?.ears === 5 ? 344 : 14, 3);
        a.saved = JSON.stringify(a.model.save());
        a.say(a.name + " loaded");
      });
    });
  }
  shuffle(seed = (Math.random() * 4294967296) >>> 0) {
    const a = this.editor;
    const b = randomBody(this.body!.family, seed);
    const make = function* () {
      yield* a.model.characterSteps(b, true, a.guideBatch);
      yield;
    };
    a.defer(make(), "Styling character", () => {
      this.reset();
      a.customName = familyName(b.family) + " " + seed;
      a.camera(12, 3);
      a.say("Seed " + seed + "   ·   Undo to restore the previous look");
    });
  }
  edit(patch: Partial<Body>) {
    const b = { ...this.body!, ...patch };
    try {
      validateBody(b);
    } catch (e) {
      this.editor.say(e instanceof Error ? e.message : String(e));
      return false;
    }
    this.editor.editShape({ body: b });
    return true;
  }
  choose(style: string) {
    this.update({ style }, true);
  }
  update(patch: Partial<Selection>, replace = false) {
    const next = replacePart(
      this.body!,
      this.part,
      this.side,
      this.link,
      replace ? (patch as Selection) : { ...this.selection, ...patch },
    );
    this.edit({ parts: next.parts });
  }
  stance(value: "plantigrade" | "digitigrade") {
    this.edit({ parts: setStance(this.body!, value).parts });
    this.part = "shin";
    this.side = 1;
  }
  face(patch: Partial<Face>) {
    this.edit({
      face: {
        ...this.body!.face,
        ...(patch.expression !== undefined ? { mouth: moods[patch.expression].mouth } : {}),
        ...patch,
      },
    });
  }
  fit(patch: Partial<FaceFit> | null) {
    this.edit({
      face: changeFit(this.body!.face, this.feature, this.featureSide, this.linkFace, patch),
    });
  }
  adjust(patch: Partial<Accessory>) {
    this.edit({
      attachments: this.body!.attachments.map((a, i) => (i === this.item ? { ...a, ...patch } : a)),
    });
  }
  remove() {
    const attachments = this.body!.attachments.filter((_, i) => i !== this.item);
    this.edit({ attachments });
    this.item = Math.min(this.item, attachments.length - 1);
    this.cancel();
  }
  cancel() {
    this.placing = "";
    this.moving = false;
    this.editor.dirty = true;
  }
  begin(x: number, y: number) {
    const a = this.editor;
    if (a.section === 2) return false;
    if (a.section === 4 && beginProportion(a, x, y)) return true;
    const s = a.model.surface,
      extras = a.section === 3;
    const pick = mountPicker(
      s,
      detailParts(a.model),
      a.view,
      extras ? placedItems(a.model) : undefined,
    );
    const result = pick(...a.view.screen(x, y - 52), extras && !this.placing && !this.moving);
    if (a.section === 1) {
      if (!result.feature && (result.part?.part === "neck" || result.part?.part === "head")) {
        this.feature = result.part.part === "neck" ? "ruff" : "crown";
        this.faceStyles = false;
        this.facePage = 2;
        a.scroll = 0;
        a.dirty = true;
        return true;
      }
      if (result.part?.part !== "head" && !result.feature) return false;
      this.faceStyles = false;
      const key = (this.feature = result.feature ?? "crown");
      const side = (this.featureSide = (result.anchor?.support?.position[0] ?? 1) < 0 ? -1 : 1);
      const value = faceFit(this.body!.face, key, side);
      const { K, B } = a.view,
        pose = s.body!.cage.pose;
      const outward = dual(key) ? side : 1;
      a.dirty = true;
      a.scroll = 0;
      a.active = {
        initialZoom: a.model.camera.zoom,
        visual: true,
        control: (mx, my) => {
          if (
            mx < a.left ||
            my < 52 ||
            my > 676 ||
            (!a.model.shaping && Math.hypot(mx - x, my - y) < 2)
          )
            return;
          const vec = (k: number) => (((mx - x) * B.r[k] - (my - y) * B.u[k]) * 1000) / K;
          const local = pose?.undo(vec(0), vec(1), vec(2));
          const motion = (k: number) => (local ? local[k] : vec(k));
          const signal =
            !!this.body!.face.visor && ["eyes", "brows", "nose", "mouth"].includes(key);
          const step = (name: "x" | "y" | "z", v: number) => {
            const [lo, hi] = fitRange(key, name, signal);
            return clamp(Math.round((value[name] ?? 0) + v), lo, hi);
          };
          this.fit({
            x: step("x", outward * motion(0)),
            y: step("y", motion(1)),
            z: step("z", motion(2)),
          });
        },
      };
      return true;
    }
    if (!extras) {
      if (!result.part) return false;
      this.part = result.part.part;
      this.side = result.part.side || 1;
      if (a.section !== 4 || this.shapePage !== 2) this.shapePage = 0;
      this.sectionIndex = this.shapePage === 2 ? nearestSection(a, x, y) : 0;
      a.scroll = 0;
      this.group = -1;
      a.dirty = true;
      return true;
    }
    if (result.id >= 0) this.item = result.id;
    else if (!result.anchor) return false;
    else if (this.placing) {
      const attachments = [...this.body!.attachments, newAccessory(this.placing, result.anchor)];
      try {
        validateBody({ ...this.body!, attachments });
      } catch (e) {
        a.say(e instanceof Error ? e.message : String(e));
        return true;
      }
      this.item = attachments.length - 1;
      a.model.shape({ body: { ...this.body!, attachments } });
    } else if (this.moving && this.accessory) {
      a.model.shape({
        body: {
          ...this.body!,
          attachments: this.body!.attachments.map((t, i) =>
            i === this.item ? { ...t, ...result.anchor } : t,
          ),
        },
      });
    } else return false;
    this.cancel();
    a.active = {
      control: (mx, my) => {
        if (mx < a.left || my < 52 || my > 676 || Math.hypot(mx - x, my - y) < 2) return;
        const { anchor } = pick(...a.view.screen(mx, my - 52));
        if (anchor) this.adjust(anchor);
      },
      visual: true,
    };
    a.scroll = 0;
    a.dirty = true;
    return true;
  }
  focus(yaw?: number, tilt?: number, keep = false) {
    const a = this.editor,
      h = a.model.surface.body!.cage.head;
    const c = a.model.camera;
    if (yaw !== undefined) c.yaw = (yaw + 360) % 360;
    if (tilt !== undefined) c.tilt = clamp(tilt, -90, 90);
    const basis = axes(c.yaw, c.tilt);
    const cage = a.model.surface.body!.cage;
    if (this.suit && cage.frames.has("head")) {
      let xmin = Infinity,
        xmax = -Infinity,
        ymin = Infinity,
        ymax = -Infinity;
      const include = (p: number[]) => {
        const x = dot(p, basis.r),
          y = dot(p, basis.u);
        xmin = Math.min(xmin, x);
        xmax = Math.max(xmax, x);
        ymin = Math.min(ymin, y);
        ymax = Math.max(ymax, y);
      };
      for (const v of detailParts(a.model).head.vertices) include(v);
      const { pins, mesh } = placedItems(a.model);
      for (const [j, pin] of pins.entries()) {
        if (!pin.slot.support || pin.slot.support.kind === "paws") continue;
        for (let i = pin.start; i < (pins[j + 1]?.start ?? mesh.vertices.length); i++)
          include(mesh.vertices[i]);
      }
      const unit = Math.min(a.stage * 0.68, 640 * 0.76);
      if (!keep)
        c.zoom = clamp(
          Math.min((a.stage * 0.842) / (xmax - xmin + 0.105), 479 / (ymax - ymin + 0.11)) / unit,
          0.01,
          7,
        );
      const k = c.zoom * unit;
      c.x = clamp((-k * (xmin + xmax) * 0.5) / a.stage, -3, 3);
      c.y = clamp(0.01 + (k * (ymin + ymax) * 0.5) / 640, -3, 3);
      this.portrait = true;
      a.dirty = true;
      return;
    }
    const bottom = h.chin - h.height * 0.223;
    let top = h.chin + h.height,
      span = h.width * 1.12;
    if (this.suit) {
      // Only include head-mounted accessories in the portrait. A high
      // wingtip or raised forearm should not zoom the face back out.
      const fit = (v: number[]) => {
        if (v[1] < h.chin - h.height * 0.09) return;
        top = Math.max(top, v[1]);
        span = Math.max(span, 2 * Math.abs(v[0]), 2 * Math.abs(v[2] - h.z - h.depth * 0.143));
      };
      for (const v of detailParts(a.model).head.vertices) fit(v);
      const { mesh, ends, anchors } = placedItems(a.model);
      for (let i = 0; i < ends.length; i++) {
        if (anchors[i][1] < h.chin - h.height * 0.1) continue;
        for (let j = ends[i - 1] ?? 0; j < ends[i]; j++) fit(mesh.vertices[mesh.indices[j]]);
      }
      top += 0.066;
    }
    const p = [0, (top + bottom) * 0.5, h.z + h.depth * 0.143];
    const unit = Math.min(a.stage * 0.68, 640 * 0.76);
    if (!keep)
      c.zoom = clamp(
        Math.min((a.stage * 0.842) / (span + 0.105), 479 / (top - bottom)) / unit,
        0.01,
        7,
      );
    const k = c.zoom * unit;
    c.x = clamp((-k * dot(p, basis.r)) / a.stage, -3, 3);
    c.y = clamp(0.01 + (k * dot(p, basis.u)) / 640, -3, 3);
    this.portrait = true;
    a.dirty = true;
  }
}
