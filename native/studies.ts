// Build the editable reference studies using only the ordinary editor API.
// All coordinates for placements and strokes use the same camera and surface
// picker as mouse input. No meshes, prebaked strands or custom image maps.
import { mkdirSync, writeFileSync } from "node:fs";
import { newBody, bodyTypes, validateBody } from "../mods/editor/scripts/character/catalog.ts";
import { positionOn } from "../mods/editor/scripts/character/random.ts";
import { newAccessory } from "../mods/editor/scripts/character/accessories.ts";
import { placedItems } from "../mods/editor/scripts/character/appearance.ts";
import {
  family,
  model,
  current,
  head,
  pose,
  pin,
  stroke,
  sculpt,
  cheek,
  change,
} from "./studio.ts";

const directory = process.argv[2] ?? "mods/fursuit/scripts/studies";
const publishing = directory === "mods/fursuit/scripts/studies",
  files: string[] = [];
mkdirSync(directory, { recursive: true });
const decorate: Record<string, () => void> = {
  sorbet() {
    const crown = head().chin + head().height;
    stroke({
      tool: "Solid",
      x: 0.038,
      y: crown - 0.074,
      size: 1.5,
      strength: 88,
      hard: 67,
      palette: { pigment: "#ae5319" },
    });
    stroke({
      tool: "Solid",
      x: 0.012,
      y: crown - 0.115,
      size: 1.3,
      strength: 84,
      hard: 79,
      palette: { pigment: "#bc6221" },
      mirror: false,
    });
    stroke({
      tool: "Solid",
      x: 0.178,
      y: crown - 0.094,
      size: 4,
      strength: 73,
      palette: { pigment: "#d57932", faceMask: "ears" },
    });
    stroke({
      tool: "Solid",
      x: 0.211,
      y: crown - 0.102,
      size: 2.25,
      strength: 86,
      palette: { pigment: "#50271b", faceMask: "ears" },
    });
    cheek(18, "#ffe6c8", 55);
    pin("rod", 0.073, crown - 0.039, {
      pair: true,
      size: 19,
      upright: true,
      roll: -11,
      pitch: 2,
      lift: -2.3,
      bend: 18,
      width: 108,
      color: "#fff0dc",
      trim: "#d91642",
    });
    pin("bow", 0, head().chin - 0.085, {
      size: 21,
      height: 165,
      width: 116,
      upright: true,
      lift: 3.86,
      color: "#ec173a",
    });
    pose({
      armL: { angle: 28, pitch: 32 },
      armR: { angle: 2, pitch: 21 },
      forearmL: { angle: -21, turn: -24, pitch: 106 },
      forearmR: { angle: -31, pitch: 47, turn: -39 },
      handL: {
        turn: -45,
        pitch: 15,
        paw: { pads: 116, curl: 0.27, curls: [0.21, -0.19, 0.04], spread: 106, contrast: 1 },
      },
      handR: { turn: 15, pitch: -18 },
      thighL: { pitch: 7, angle: 5 },
      thighR: { pitch: -5, angle: 6 },
      shinL: { pitch: 12 },
      shinR: { pitch: 13 },
    });
  },
  riptide() {
    pin(
      "sickle",
      -0.018,
      0.36,
      {
        size: 32,
        upright: true,
        lift: -3.55,
        yaw: 88,
        roll: 0,
        pitch: 36,
        bend: 37,
        width: 68,
        color: "#647794",
        trim: "#323244",
      },
      180,
    );
    const tailTip = positionOn(model.surface.body!.cage, "tail", 0, 0, 0.933);
    const item = {
      ...newAccessory("fursuit:fork", tailTip),
      upright: true,
      size: 41,
      lift: -2.8,
      yaw: 36,
      roll: 4,
      width: 84,
      depth: 93,
      bend: 68,
      color: "#637695",
      trim: "#e9eef6",
    };
    const cuff = {
      ...newAccessory(
        "fursuit:sickle",
        positionOn(model.surface.body!.cage, "forearm", 1, 1.51, 0.576),
      ),
      pair: true,
      size: 17,
      yaw: 38,
      roll: -25,
      pitch: -9,
      lift: -2.6,
      bend: 53,
      color: "#6582a4",
      trim: "#202437",
    };
    change({ attachments: [...current().attachments, item, cuff] });
    pose({
      armL: { angle: 8, pitch: 8 },
      armR: { angle: 13, pitch: 29 },
      forearmL: { angle: -25, turn: -14, pitch: 34 },
      forearmR: { angle: -14, turn: -13, pitch: 81 },
      handL: { turn: 19, pitch: 0 },
      handR: {
        turn: -41,
        pitch: 13,
        paw: {
          claw: "#141326",
          clawMm: 21,
          pads: 96,
          contrast: 1,
          curl: 0.36,
          curls: [-0.17, 0.17, 0.45],
        },
      },
      thighL: { pitch: -5, angle: 14 },
      thighR: { pitch: 5, angle: 11 },
      shinL: { pitch: 17, angle: -5 },
      shinR: { pitch: 19, angle: -7 },
    });
  },
  bracken() {
    const crown = head().chin + head().height;
    stroke({
      tool: "Solid",
      x: 0.215,
      y: crown - 0.107,
      size: 3.2,
      strength: 96,
      to: [0.281, crown - 0.095],
      palette: { pigment: "#342632", faceMask: "ears" },
    });
    pin("branch", 0.079, crown - 0.023, {
      pair: true,
      size: 36,
      upright: true,
      pitch: 19,
      roll: 11,
      yaw: 6,
      width: 102,
      height: 122,
      lift: -1.6,
      color: "#271e24",
      trim: "#433032",
      bend: 39,
    });
    pose({
      armL: { angle: 2, pitch: -6 },
      armR: { angle: -5, pitch: 11 },
      forearmL: { pitch: 13, angle: -11 },
      forearmR: { pitch: 53, turn: -41, angle: -29 },
      thighL: { angle: 8, pitch: -9 },
      thighR: { angle: 6, pitch: 8 },
      shinR: { pitch: 6 },
      shinL: { pitch: 5 },
    });
  },
  garnet() {
    pin(
      "vaned",
      -0.136,
      0.442,
      {
        size: 68,
        pair: true,
        upright: true,
        yaw: 12,
        roll: -19,
        bend: 69,
        height: 152,
        width: 98,
        lift: -2.5,
        color: "#ffdf9a",
        trim: "#5a172e",
      },
      180,
    );
    const crown = head().chin + head().height;
    pin("feather", 0.041, crown - 0.026, {
      size: 19,
      pair: true,
      upright: true,
      roll: -12,
      pitch: 39,
      lift: -3.2,
      color: "#811b39",
    });
    pose({
      armL: { angle: 13, pitch: -2 },
      armR: { angle: 13, pitch: -3 },
      forearmL: { turn: -57, angle: -41, pitch: 45 },
      forearmR: { turn: -56, angle: -40, pitch: 48 },
      handL: { pitch: -8, turn: 5 },
      handR: { pitch: -6, turn: 5 },
      thighL: { pitch: -3, angle: 10 },
      thighR: { pitch: 4, angle: 13 },
    });
  },
  pulse() {
    const y = head().chin + head().height * 0.409;
    const c = "#c8c0db",
      trim = "#54446e",
      cyan = "#02d6ff";
    pin(
      "flare",
      -0.07,
      y,
      {
        pair: true,
        upright: true,
        yaw: 87,
        size: 19,
        lift: 0.98,
        color: c,
        trim,
        bend: 96,
        height: 106,
      },
      90,
    );
    pin(
      "port",
      -0.075,
      y - 0.01,
      {
        pair: true,
        upright: true,
        yaw: 80,
        size: 12.3,
        lift: 1.83,
        color: c,
        trim: cyan,
        bend: 100,
      },
      90,
    );
    pin(
      "plate",
      -0.006,
      0.434,
      {
        size: 23,
        pair: true,
        upright: true,
        yaw: 68,
        pitch: 9,
        roll: 20,
        lift: -0.56,
        color: c,
        trim,
        bend: 50,
        height: 89,
      },
      90,
    );
    pin(
      "port",
      -0.006,
      0.44,
      {
        size: 12.5,
        pair: true,
        upright: true,
        yaw: 70,
        pitch: 21,
        lift: 4.41,
        color: c,
        trim: cyan,
        bend: 0,
      },
      90,
    );
    pin(
      "flare",
      0.039,
      0.425,
      {
        size: 20,
        pair: true,
        upright: true,
        yaw: 89,
        lift: 1.2,
        color: c,
        trim,
        bend: -24,
        height: 129,
      },
      90,
    );
    pin("plate", 0, 0.299, {
      size: 35,
      upright: true,
      lift: 1.61,
      color: "#928cbb",
      trim,
      height: 94,
      bend: 46,
      depth: 59,
    });
    pin("plate", 0, 0.409, {
      size: 45,
      upright: true,
      lift: 1.3,
      color: c,
      trim,
      height: 67,
      bend: 40,
      depth: 53,
    });
    pin("port", 0, 0.431, { size: 8.7, upright: true, color: c, trim: cyan, bend: 99, lift: 6.84 });
    pin(
      "plate",
      -0.07,
      0.122,
      {
        size: 18,
        pair: true,
        upright: true,
        yaw: 55,
        pitch: 29,
        lift: 1.01,
        color: c,
        trim,
        bend: 87,
        height: 120,
      },
      90,
    );
    pin("plate", 0.145, -0.452, {
      size: 23,
      pair: true,
      upright: true,
      yaw: 6,
      pitch: -13,
      roll: -3,
      lift: -0.39,
      color: c,
      trim,
      bend: 72,
      height: 93,
      depth: 77,
    });
    pose({
      armL: { pitch: 4, angle: -5 },
      armR: { pitch: -4, angle: 5 },
      forearmL: { turn: -12, angle: -9, pitch: 16 },
      forearmR: { pitch: 34, angle: -29, turn: -24 },
      thighL: { pitch: 5, angle: 8 },
      thighR: { pitch: -6, angle: 3 },
      shinL: { angle: 3 },
      shinR: { angle: -3 },
    });
  },
  ion() {
    const y = head().chin + head().height * 0.454;
    const c = "#37304a",
      trim = "#7a8296",
      cyan = "#3bfff7";
    pin(
      "flare",
      -0.054,
      y,
      {
        pair: true,
        upright: true,
        yaw: 89,
        size: 19,
        lift: 1.6,
        color: c,
        trim,
        bend: -76,
        height: 191,
        roll: -9,
      },
      90,
    );
    pin(
      "port",
      -0.074,
      y - 0.006,
      {
        pair: true,
        upright: true,
        yaw: 75,
        size: 13.6,
        lift: 2.86,
        color: c,
        trim: cyan,
        bend: -100,
      },
      90,
    );
    pin(
      "plate",
      -0.005,
      0.461,
      {
        size: 22,
        pair: true,
        upright: true,
        yaw: 74,
        pitch: 17,
        roll: 13,
        lift: 0.19,
        color: c,
        trim,
        bend: 69,
        height: 86,
      },
      90,
    );
    pin(
      "port",
      -0.005,
      0.469,
      {
        size: 10,
        pair: true,
        upright: true,
        yaw: 75,
        pitch: 33,
        lift: 4.53,
        color: c,
        trim: cyan,
        bend: -100,
      },
      90,
    );
    pin("plate", 0, 0.426, {
      size: 40,
      upright: true,
      lift: 1.46,
      color: c,
      trim,
      height: 73,
      bend: 26,
      depth: 53,
    });
    pin("port", 0, 0.426, { size: 12, upright: true, lift: 5.54, color: c, trim: cyan, bend: 53 });

    pin("plate", 0.119, -0.589, {
      size: 18,
      pair: true,
      upright: true,
      yaw: 6,
      pitch: -4,
      roll: 2,
      lift: -0.71,
      color: c,
      trim,
      bend: 78,
      height: 137,
      depth: 77,
    });
    pose({
      armL: { pitch: 8, angle: -4 },
      armR: { pitch: 19, angle: 0 },
      forearmL: { turn: -36, pitch: 42, angle: -18 },
      forearmR: { turn: -29, pitch: 95, angle: -8 },
      handL: { turn: 20, pitch: -12 },
      handR: {
        turn: -75,
        pitch: 41,
        paw: {
          padColor: "#64c3e9",
          lengths: [96, 116, 101, 86],
          pads: 101,
          curl: 0.34,
          curls: [-0.14, -0.12, 0.08, 0.23],
        },
      },
      thighL: { angle: 2, pitch: -6 },
      thighR: { angle: 7, pitch: 8 },
      shinR: { angle: 3 },
    });
  },
  monsoon() {
    stroke({
      tool: "Comb",
      x: 0.101,
      y: head().chin + head().height * 0.357,
      size: 7.25,
      strength: 81,
      to: [0.148, head().chin + head().height * 0.328],
      palette: { faceMask: "cheeks" },
    });
    sculpt("Inflate", 0.185, 0.403, 10, 89);
    const y = head().chin + head().height;
    pin("sweep", 0.085, y - 0.029, {
      size: 36,
      color: "#214493",
      trim: "#ffad22",
      upright: true,
      pair: true,
      roll: -34,
      bend: 61,
      pitch: 15,
      lift: -2.3,
      width: 99,
      depth: 91,
    });
    pin("spur", 0, y - 0.106, {
      size: 11.5,
      color: "#2784bd",
      trim: "#14478c",
      upright: true,
      pitch: -23,
      lift: -2.1,
      width: 76,
    });
    pin("spur", 0.134, y - 0.204, {
      size: 16,
      color: "#229ed9",
      trim: "#15559d",
      pair: true,
      upright: true,
      roll: -101,
      yaw: 32,
      pitch: 11,
      lift: -2.6,
    });
    pin(
      "sail",
      -0.14,
      0.487,
      {
        size: 64,
        color: "#157aed",
        trim: "#0c2979",
        upright: true,
        yaw: 25,
        roll: -8,
        height: 86,
        width: 115,
        bend: 14,
        lift: -2.9,
      },
      180,
    );
    pin(
      "sail",
      0.14,
      0.47,
      {
        size: 62,
        color: "#157aed",
        trim: "#0c2979",
        upright: true,
        yaw: -23,
        roll: 3,
        height: 87,
        width: 123,
        bend: 14,
        lift: -2.9,
        flip: true,
      },
      180,
    );
    pin("ridge", 0, 0.324, {
      size: 39,
      upright: true,
      color: "#46cddc",
      trim: "#7ce5f3",
      width: 219,
      depth: 34,
      lift: 1.24,
      bend: 40,
    });
    pose({
      armL: { pitch: 15, angle: 14 },
      armR: { pitch: 31, angle: 12 },
      forearmL: { turn: -17, pitch: 54, angle: -32 },
      forearmR: { turn: -21, pitch: 83, angle: -27 },
      handL: { turn: -49, pitch: 9 },
      handR: {
        turn: -69,
        pitch: 28,
        paw: {
          digits: 4,
          spread: 125,
          clawMm: 24,
          curl: 0.31,
          curls: [-0.23, -0.08, 0.12, 0.33],
          lengths: [90, 132, 100, 77],
          padColor: "#eaa956",
          claw: "#141932",
          pads: 88,
        },
      },
      thighL: { pitch: -9, angle: 19 },
      thighR: { pitch: 11, angle: 18 },
      shinL: { pitch: 29, angle: -10 },
      shinR: { pitch: 29, angle: -6 },
      footR: { turn: 19 },
      footL: { turn: 24 },
    });
  },
  opal() {
    const y = head().chin + head().height;
    pin("sweep", 0.081, y - 0.026, {
      size: 34,
      color: "#c0a1df",
      trim: "#77c8df",
      upright: true,
      pair: true,
      roll: -15,
      bend: 39,
      pitch: 21,
      lift: -3.1,
      width: 95,
    });
    pin("spur", 0, y - 0.113, {
      size: 10,
      color: "#c6a9dc",
      trim: "#81b8df",
      upright: true,
      pitch: -18,
      lift: -1.55,
      width: 67,
    });
    pin("spur", 0.156, y - 0.214, {
      size: 10.4,
      color: "#ad9bd6",
      trim: "#73c4fa",
      pair: true,
      upright: true,
      roll: -115,
      yaw: 27,
      pitch: 17,
      lift: -1.9,
      width: 75,
    });
    pin(
      "sail",
      -0.119,
      0.451,
      {
        size: 57,
        pair: true,
        color: "#702990",
        trim: "#ddd2f4",
        upright: true,
        yaw: 26,
        roll: -9,
        height: 86,
        bend: 12,
        lift: -2.1,
      },
      180,
    );
    pose({
      armL: { angle: 34, pitch: 41 },
      armR: { angle: 2, pitch: 1 },
      forearmL: { angle: -12, turn: -16, pitch: 103 },
      forearmR: { pitch: 18, angle: -14, turn: -4 },
      handL: {
        pitch: 23,
        turn: -56,
        paw: {
          pads: 103,
          curl: 0.31,
          curls: [-0.11, -0.26, 0.27, 0.54],
          lengths: [99, 118, 104, 88],
          spread: 123,
          clawMm: 19,
          claw: "#77559b",
        },
      },
      handR: { pitch: -21, turn: -9 },
      thighL: { pitch: 9, angle: 4 },
      thighR: { pitch: -7, angle: 0 },
      shinL: { pitch: 11 },
      shinR: { pitch: 11 },
    });
  },
  biscuit() {
    cheek(26, "#f0c797", 56);
    sculpt("Grab", 0.109, head().chin + head().height * 0.33, 8, 66, 0.003, -0.012);
    pose({
      armL: { angle: -3, pitch: 26 },
      armR: { angle: -3, pitch: 26 },
      forearmL: { turn: -24, angle: -28, pitch: 20 },
      forearmR: { turn: -23, angle: -28, pitch: 24 },
      thighR: { pitch: 1 },
      thighL: { pitch: 9 },
    });
  },
  pepper() {
    cheek(15, "#bab5ba", 43);
    for (const [x, y, size] of [
      [0.155, 0.917, 2.51],
      [0.195, 0.998, 2.31],
      [0.14, 0.984, 1.38],
    ]) {
      stroke({
        tool: "Solid",
        x,
        y: head().chin + head().height * y,
        size,
        strength: 89,
        hard: 51,
        palette: { pigment: "#30202b", faceMask: "ears" },
      });
    }
    sculpt("Grab", 0, head().chin + head().height * 0.244, 7.5, 65, 0, -0.009);
    for (const [x, y] of [
      [0.167, -0.136],
      [0.164, -0.238],
      [0.111, -0.02],
      [0.237, 0.416],
    ]) {
      stroke({
        tool: "Speckle",
        x,
        y,
        size: 14,
        strength: 88,
        palette: { pepper: 62, pigment: "#eee9e4" },
      });
    }
    stroke({
      tool: "Solid",
      x: 0.154,
      y: -0.055,
      size: 14,
      strength: 71,
      palette: { pigment: "#968c8b" },
    });
    stroke({
      tool: "Speckle",
      x: 0.167,
      y: -0.131,
      size: 13,
      strength: 87,
      palette: { pepper: 32, pigment: "#332d38" },
    });

    pose({
      armL: { pitch: 11 },
      armR: { pitch: 6 },
      forearmL: { angle: -12, turn: 11, pitch: 88 },
      forearmR: { angle: -9, turn: -4, pitch: 62 },
      handL: { turn: -36, pitch: 6 },
      handR: { turn: 23, pitch: -5 },
      thighL: { pitch: 3 },
      thighR: { pitch: -2 },
    });
  },
  current() {
    cheek(22, "#d99467", 58);
    sculpt("Inflate", 0.066, head().chin + head().height * 0.328, 8, 84);
    stroke({
      tool: "Curl",
      x: 0,
      y: head().chin + head().height * 0.993,
      size: 8,
      strength: 44,
      palette: { faceMask: "fringe" },
    });

    pin("beads", 0, head().chin - 0.105, {
      size: 45,
      color: "#0c9d9e",
      trim: "#edbd6c",
      upright: true,
      lift: 4.19,
      bend: -55,
      depth: 78,
    });
    pose({
      armL: { pitch: 17 },
      armR: { pitch: 17 },
      forearmL: { pitch: 52, turn: -33, angle: -33 },
      forearmR: { pitch: 62, turn: -28, angle: -33 },
      handL: { pitch: 11, turn: 5 },
      handR: { pitch: 19, turn: 7 },
      thighL: { pitch: 8 },
      thighR: { pitch: -7 },
      shinL: { pitch: 11 },
      shinR: { pitch: 11 },
    });
  },
  cirrus() {
    stroke({
      tool: "Cut",
      x: 0,
      y: head().chin + head().height * 0.912,
      size: 10,
      strength: 100,
      time: 0.81,
      palette: { clip: 7 },
    });
    pin("glasses", 0, head().chin + head().height * 0.647, {
      size: 30,
      color: "#17141f",
      upright: true,
      lift: -2.3,
      bend: 24,
      height: 80,
    });
    pose({
      armL: { pitch: 4, angle: 5 },
      armR: { pitch: 13, angle: -6 },
      forearmL: { pitch: 34, angle: -31, turn: -29 },
      forearmR: { pitch: 99, angle: -19, turn: -26 },
      handR: { turn: -17, pitch: 24 },
      thighL: { angle: 8, pitch: 7 },
      thighR: { pitch: -4 },
    });
  },
  heath() {
    sculpt("Grab", 0.042, head().chin + head().height * 0.333, 8.75, 61, 0.007, 0.012);
    cheek(25, "#644334", 68);
    pin(
      "spiral",
      -0.052,
      head().chin + head().height * 0.851,
      {
        pair: true,
        size: 35,
        color: "#a3824e",
        trim: "#432412",
        upright: true,
        roll: -12,
        bend: -26,
        lift: -0.81,
        yaw: 69,
        pitch: -7,
        depth: 77,
        width: 115,
        height: 123,
      },
      83,
    );
    pose({
      armL: { pitch: 6, angle: -8 },
      armR: { pitch: -4, angle: -1 },
      forearmL: { pitch: 29, angle: -12 },
      thighL: { angle: 9, pitch: -5 },
      thighR: { pitch: 8, angle: 7 },
    });
  },
  pollen() {
    const crown = head().chin + head().height;
    pin("feelers", 0.073, crown - 0.049, {
      size: 39,
      color: "#1a1523",
      pair: true,
      upright: true,
      bend: 100,
      pitch: -2,
      roll: -14,
      lift: -1.7,
    });
    const back = head().chin - 0.15;
    pin(
      "fan",
      -0.092,
      back,
      {
        size: 67,
        lift: -4,
        pair: true,
        color: "#ff551c",
        trim: "#481227",
        upright: true,
        bend: 7,
        roll: 1,
        yaw: 17,
        height: 91,
      },
      180,
    );
    pin(
      "fan",
      -0.081,
      back - 0.045,
      {
        size: 53,
        lift: -4,
        pair: true,
        color: "#ed3e18",
        trim: "#3a1328",
        upright: true,
        roll: -53,
        yaw: 18,
        height: 97,
      },
      180,
    );
    pose({
      armL: { pitch: -4, angle: 11 },
      armR: { pitch: 6, angle: 5 },
      forearmL: { turn: 25, angle: -7, pitch: 29 },
      forearmR: { turn: -16, angle: -26, pitch: 36 },
      handL: { pitch: 2, turn: 25 },
      thighL: { angle: 3, pitch: -3 },
      thighR: { angle: 7, pitch: 8 },
    });
  },
};
for (const example of bodyTypes.get(family)!.examples!.slice(2)) {
  if (!publishing && process.argv[3] && !process.argv[3].split(",").includes(example.id)) continue;
  const body = newBody(family, example);
  body.attachments = [];
  validateBody(body);
  model.character(body);
  Object.assign(model.scene, {
    variation: example.id === "pepper" ? 72 : 42,
    bundle: 72,
    rough: 74,
    fill: 21,
    shadow: 81,
    rim: 103,
    az: -38,
    alt: 39,
  });
  decorate[example.id]?.();
  const headPose: Record<string, [number, number, number]> = {
    biscuit: [-6, 1, -7],
    pepper: [10, -6, 5],
    current: [-11, -9, -5],
    cirrus: [-8, 3, 3],
    heath: [7, -3, -5],
    pollen: [-4, -3, 8],
    pulse: [-7, 1, -4],
    ion: [-10, -7, 4],
    monsoon: [-12, -6, -5],
    opal: [9, 3, 7],
    sorbet: [6, -6, 8],
    riptide: [-8, 3, -7],
    bracken: [-6, 1, 6],
    garnet: [-4, -2, -4],
  };
  if (headPose[example.id]) {
    const [turn, pitch, angle] = headPose[example.id];
    pose({ head: { turn, pitch, angle } });
  }
  const mesh = placedItems(model).mesh;
  if (!mesh.vertices.every((p) => p.every(Number.isFinite))) throw Error("Invalid accessory mesh");
  const file = JSON.stringify(model.save());
  writeFileSync(directory + "/" + example.id + ".json", file);
  files.push(example.id);
  console.log(
    example.name,
    mesh.vertices.length,
    "accessory vertices",
    file.length,
    "project bytes",
  );
}

if (publishing) {
  // Literal imports let the offline player and web bundle ship the same
  // projects. They are read only when the corresponding card is chosen.
  const source = [
    "// Generated by bun native/studies.ts from the ordinary editor APIs.",
    ...files.map((id, i) => "import look" + i + ' from "./studies/' + id + '.json";'),
    "export const projects: Record<string,string> = {",
    ...files.map((id, i) => '  "' + id + '": JSON.stringify(look' + i + "),"),
    "};",
    "",
  ].join("\n");
  writeFileSync("mods/fursuit/scripts/projects.ts", source);
}
