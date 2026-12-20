const $ = (selector) => document.querySelector(selector);
const cameras = {
  body: "Three-quarter",
  front: "Front",
  side: "Side",
  turn: "Reverse angle",
  back: "Back",
  head: "Portrait",
  profile: "Profile",
};
const variants = grooms.map(([id, name, note]) => ({
  id,
  name,
  note,
  lead: "head",
  species: "Starter · Face only",
  controls: ["Face · Coat", "Grooming", "Colors"],
}));
const bodies = builds.map(([id, name, note]) => ({
  id,
  name,
  note,
  lead: "front",
  species: "Starter · Same wardrobe",
  controls: ["Shape", "Build & pose", "Selected part"],
}));
let list = studies,
  index = 0,
  view = "body";
const embedded = globalThis.embeddedGallery;
const imagePath = (id, angle) =>
  embedded ? embedded.images[id + "-" + angle] : "renders/" + id + "-" + angle + ".webp";
const projectPath = (id) =>
  embedded
    ? embedded.projects[id]
    : (list === studies
        ? "../../mods/fursuit/scripts/studies/"
        : list === bodies
          ? "shapes/"
          : "edits/") +
      id +
      ".json";
const text = (selector, value) => ($(selector).textContent = value);
function toggle(button, on) {
  button.classList.toggle("on", on);
  button.setAttribute("aria-pressed", String(on));
}
function button(label, action) {
  const b = document.createElement("button");
  b.innerText = label;
  b.onclick = action;
  return b;
}
function setView(angle) {
  view = angle;
  const item = list[index];
  const image = $("#image");
  image.src = imagePath(item.id, angle);
  image.alt = item.name + " · " + cameras[angle];
  for (const b of $(".tabs").children) toggle(b, b.dataset.view === view);
  history.replaceState(null, "", "#" + item.id + "/" + angle);
}
function pick(i, preferred) {
  index = (i + list.length) % list.length;
  const item = list[index];
  const suits = list === studies;
  const pad = (x) => String(x).padStart(2, "0");
  text(
    "#counter",
    (suits ? "Study " : list === bodies ? "Build " : "Groom ") +
      pad(index + 1) +
      " / " +
      pad(list.length),
  );
  text("#name", item.name);
  text("#species", item.species);
  text("#detail", item.note);
  $(".dots").replaceChildren(
    ...(item.colors ?? []).map((color) => {
      const dot = document.createElement("li");
      dot.style.backgroundColor = color;
      dot.title = color;
      dot.setAttribute("aria-label", color);
      return dot;
    }),
  );
  $(".tags").replaceChildren(
    ...item.controls.map((control) => {
      const span = document.createElement("span");
      span.textContent = control;
      return span;
    }),
  );
  $("#file").href = projectPath(item.id);
  if (!embedded && location.protocol === "file:") {
    $("#file").removeAttribute("download");
    $("#file").target = "_blank";
    $("#file").textContent = "View JSON · Save with Ctrl+S ↗";
  } else {
    $("#file").download = item.id + ".json";
  }
  if (suits) {
    const ref = document.createElement("a");
    ref.href = item.url;
    ref.textContent = item.ref + " · " + item.maker;
    ref.target = "_blank";
    ref.rel = "noopener noreferrer";
    $("#credit").replaceChildren("Reference  ", ref);
  } else if (list === bodies)
    text("#credit", "The face, colors and all twelve cuts are unchanged.");
  else text("#credit", "Same head shape in every view. Only the coat and groom change.");
  const angles = suits
    ? Object.keys(cameras)
    : list === bodies
      ? ["front", "body", "side"]
      : ["head", "profile"];
  $(".tabs").replaceChildren(
    ...angles.map((angle) => {
      const b = button(cameras[angle], () => setView(angle));
      b.dataset.view = angle;
      return b;
    }),
  );
  [...$(".cards").children].forEach((b, i) => toggle(b, i === index));
  setView(angles.includes(preferred) ? preferred : item.lead);
}
function openList(next, start = 0, angle) {
  list = next;
  toggle($("#suits"), list === studies);
  toggle($("#hair"), list === variants);
  toggle($("#shape"), list === bodies);
  $(".cards").classList.toggle("bodies", list === bodies);
  text(
    "#heading",
    list === studies
      ? "All 14 studies"
      : list === bodies
        ? "Eight builds and poses"
        : "Five stages on the same head",
  );
  $(".cards").classList.toggle("grooms", list === variants);
  $(".cards").replaceChildren(
    ...list.map((item, i) => {
      const b = button(item.name, () => {
        pick(i, list === studies ? undefined : view);
        if ($(".hero").getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
      });
      const img = document.createElement("img");
      img.alt = "";
      img.src = imagePath(item.id, list === bodies ? "front" : "head");
      b.prepend(img);
      return b;
    }),
  );
  pick(start, angle);
}
function step(n) {
  pick(index + n, list === studies ? undefined : view);
}
$("#prev").onclick = () => step(-1);
$("#next").onclick = () => step(1);
$("#suits").onclick = () => openList(studies);
$("#shape").onclick = () => openList(bodies);
$("#hair").onclick = () => openList(variants);
const modal = $("#large"),
  zoomed = $("#large img");
$("#zoom").onclick = $("#image").onclick = () => {
  zoomed.src = $("#image").src;
  zoomed.alt = $("#image").alt;
  zoomed.classList.remove("full");
  modal.showModal();
};
zoomed.onclick = () => zoomed.classList.toggle("full");
$("#large button").onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
document.addEventListener("keydown", (e) => {
  if (modal.open || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});
const [id, angle] = location.hash.slice(1).split("/");
const group = variants.some((x) => x.id === id)
  ? variants
  : bodies.some((x) => x.id === id)
    ? bodies
    : studies;
openList(
  group,
  Math.max(
    0,
    group.findIndex((x) => x.id === id),
  ),
  angle,
);
