import type { BodyPreset } from "@mods/fur";
import {
  baseOf,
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
  group = 0;
  featured = 0;
  portrait = false;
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
    this.item = -1;
    this.part = "chest";
    this.side = 1;
    this.link = true;
    this.group = this.coatPage = this.looks = 0;
    this.placing = "";
    this.moving = this.portrait = false;
  }
  create(family: string, preset?: BodyPreset) {
    const a = this.editor;
    a.replace(() => {
      const make = function* () {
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
    validateBody(b);
    this.editor.editShape({ body: b });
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
    if (a.section === 1 || a.section === 2) return false;
    const s = a.model.surface,
      extras = a.section === 3;
    const pick = mountPicker(
      s,
      detailParts(a.model),
      a.view,
      extras ? placedItems(a.model) : undefined,
    );
    const result = pick(...a.view.screen(x, y - 52), extras && !this.placing && !this.moving);
    if (!extras) {
      if (!result.part) return false;
      this.part = result.part.part;
      this.side = result.part.side || 1;
      a.scroll = 0;
      this.group = 0;
      a.dirty = true;
      return true;
    }
    if (result.id >= 0) this.item = result.id;
    else if (!result.anchor) return false;
    else if (this.placing) {
      const attachments = [...this.body!.attachments, newAccessory(this.placing, result.anchor)];
      validateBody({ ...this.body!, attachments });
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
    const long = this.suit && this.body!.face.ears === 3;
    const top = h.chin + h.height * (long ? 1.86 : this.suit ? 1.34 : 1);
    const bottom = h.chin - h.height * 0.246;
    const p = [0, (top + bottom) * 0.5, h.z + h.depth * 0.143];
    const unit = Math.min(a.stage * 0.68, 640 * 0.76);
    if (!keep)
      c.zoom = clamp(
        Math.min((a.stage * 0.842) / (h.width * 1.66), 479 / (top - bottom)) / unit,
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
