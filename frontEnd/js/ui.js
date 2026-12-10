export const main = document.querySelector("#main");
export const byId = id => document.getElementById(id);
export const cloneTemplate = id => byId(id).content.firstElementChild.cloneNode(true);
export const quarters = ["春", "夏", "秋", "冬"];
export const dateToday = () => new Date().toLocaleDateString("sv-SE");
const toast = document.querySelector("#toast");
let toastTimer;

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
export const options = (values, current, emptyLabel) =>
  (emptyLabel ? `<option value="">${emptyLabel}</option>` : "") +
  values.map(value => `<option${String(value) === String(current) ? " selected" : ""}>${escapeHtml(value)}</option>`).join("");
export const field = (label, markup) => `<label>${label}${markup}</label>`;
export const textInput = (name, value, placeholder = "", type = "text") =>
  `<input name="${name}" type="${type}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}"${type === "number" ? ' min="0"' : ""}>`;
export const select = (name, values, current, emptyLabel) =>
  `<select name="${name}">${options(values, current, emptyLabel)}</select>`;
const placeholder = title => `<div class="cover placeholder">${escapeHtml(title)}</div>`;
const cover = (season, title) => season?.cover
  ? `<img class="cover" src="${escapeHtml(season.cover)}" alt="${escapeHtml(title)}封面" data-cover-title="${escapeHtml(title)}" loading="lazy">`
  : placeholder(title);
export const meta = season => [season.year && `${season.year} ${season.quarter || ""}`, season.type, season.total == null ? "集數未定" : `${season.total} 集`]
  .filter(Boolean).map(escapeHtml).join(" · ");
export const progressText = season => season.total == null ? `已看 ${season.logs.length} 集` : `${season.logs.length} / ${season.total} 集`;
export const matchesTitle = (show, query) => [show.title, show.japanese, show.english].some(name => (name || "").toLowerCase().includes(query.trim().toLowerCase()));

export function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3600);
}

export function save(message, refresh) {
  refresh();
  notify(message);
}

export function setCover(root, season, title) {
  root.innerHTML = cover(season, title);
}

export function setButtonIds(root, id) {
  root.querySelectorAll("button[data-action]").forEach(button => { button.dataset.id = id; });
}

main.addEventListener("error", event => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains("series-banner")) {
    event.target.hidden = true;
  } else if (event.target instanceof HTMLImageElement && event.target.dataset.coverTitle) {
    event.target.outerHTML = placeholder(event.target.dataset.coverTitle);
  }
}, true);

export const anilistQuarters = {
  "冬": "WINTER",
  "春": "SPRING",
  "夏": "SUMMER",
  "秋": "FALL"
};
