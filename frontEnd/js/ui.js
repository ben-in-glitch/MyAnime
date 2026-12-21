/**
 * Shared dashboard UI helpers.
 * Build form controls, format watch progress, match titles, and display notifications and cover previews.
 */

import { quotes } from "./quotes.js";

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
export const watchedCount = season => season.logs?.length ?? season.watchedCount;
export const progressText = season => season.total == null ? `已看 ${watchedCount(season)} 集` : `${watchedCount(season)} / ${season.total} 集`;
export const matchesTitle = (show, query) => [show.title, show.japanese, show.english].some(name => (name || "").toLowerCase().includes(query.trim().toLowerCase()));

export function preserveTitleSelection(container, summarySelector) {
  let selectionSummary;
  container.addEventListener("pointerdown", event => {
    selectionSummary = event.target.closest("[data-selectable-titles]")?.closest(summarySelector);
  });
  container.addEventListener("click", event => {
    const summary = event.target.closest(summarySelector);
    if (summary && (event.target.closest("[data-selectable-titles]") ||
        (event.detail > 0 && summary === selectionSummary))) {
      event.preventDefault();
    }
    selectionSummary = undefined;
  });
}

function dismissToast() {
  clearTimeout(toastTimer);
  toast.hidden = true;
}

toast.addEventListener("click", dismissToast);

export function notify(message) {
  // Modal dialogs occupy the browser top layer. Keep the flash visible above them.
  const modal = document.querySelector("dialog:modal");
  if (modal && toast.parentElement !== modal) {
    modal.append(toast);
    modal.addEventListener("close", () => {
      if (toast.parentElement === modal) document.body.append(toast);
    }, { once: true });
  }
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(dismissToast, Math.min(12000, Math.max(3600, message.length * 160)));
}

export function save(message, refresh) {
  refresh();
  notify(message);
}

export function isUpcoming(release) {
  const year = Number(release.year ?? release.seasonYear);
  const quarter = release.season ?? anilistQuarters[release.quarter];
  if (!year && !quarter) return true;
  const today = new Date();
  if (year !== today.getFullYear()) return year > today.getFullYear();
  return Object.values(anilistQuarters).indexOf(quarter) > Math.floor(today.getMonth() / 3);
}

export function disableUpcomingAction(button) {
  button.disabled = true;
  button.classList.add("upcoming-action");
  button.title = "尚未上映";
  if (button.dataset.action === "increment") button.textContent = quotes.upcoming;
}

export function setCover(root, season, title, release = null) {
  root.innerHTML = cover(season, title);
  const thumbnail = root.querySelector("img");
  if (thumbnail) thumbnail.dataset.previewSrc = season.previewCover || thumbnail.src;
  if (release && isUpcoming(release)) {
    const badge = document.createElement("span");
    badge.className = "upcoming-badge";
    badge.textContent = "未上映";
    root.append(badge);
  }
}

const coverPreview = byId("search-cover-preview");
let hoveredCover;

export function hideCoverPreview() {
  coverPreview.hidden = true;
  hoveredCover = undefined;
}

main.addEventListener("pointerover", event => {
  const thumbnail = event.target.closest("img[data-preview-src]");
  if (!thumbnail || event.pointerType === "touch" || !thumbnail.closest(".search-season, .season-cover")) return;

  hoveredCover = thumbnail;
  coverPreview.hidden = true;
  coverPreview.classList.toggle("poster-preview", Boolean(thumbnail.closest("[data-timeline]")));
  coverPreview.src = thumbnail.dataset.previewSrc;
  if (coverPreview.complete) showCoverPreview();
});

function showCoverPreview() {
  const thumbnail = hoveredCover;
  const { naturalWidth, naturalHeight } = coverPreview;
  if (!thumbnail?.isConnected || !coverPreview.complete || !naturalWidth || !naturalHeight) return;
  coverPreview.style.setProperty("--preview-ratio", naturalWidth / naturalHeight);
  coverPreview.hidden = false;

  const gap = 12;
  const { top, left, right } = thumbnail.getBoundingClientRect();
  const { width, height } = coverPreview.getBoundingClientRect();
  const maxLeft = document.documentElement.clientWidth - width - gap;
  const maxTop = window.innerHeight - height - gap;
  const fitsLeft = left >= width + 2 * gap;
  const fitsRight = right + gap <= maxLeft;
  const preferLeft = (fitsLeft && thumbnail.closest(".search-import")) ||
    (!fitsRight && left > document.documentElement.clientWidth - right);
  const preferredLeft = preferLeft ? left - width - gap : right + gap;
  coverPreview.style.left = `${Math.max(gap, Math.min(preferredLeft, maxLeft))}px`;
  coverPreview.style.top = `${Math.max(gap, Math.min(top, maxTop))}px`;
}

coverPreview.addEventListener("load", showCoverPreview);

main.addEventListener("pointerout", event => {
  if (event.target === hoveredCover) hideCoverPreview();
});

coverPreview.addEventListener("error", () => {
  if (hoveredCover && coverPreview.src !== hoveredCover.src) coverPreview.src = hoveredCover.src;
  else hideCoverPreview();
});

window.addEventListener("scroll", hideCoverPreview, { capture: true, passive: true });
window.addEventListener("resize", hideCoverPreview);

export function setButtonIds(root, id) {
  root.querySelectorAll("button[data-action]").forEach(button => { button.dataset.id = id; });
}

main.addEventListener("error", event => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains("series-banner")) {
    event.target.hidden = true;
  } else if (event.target instanceof HTMLImageElement && event.target.dataset.coverTitle) {
    if (event.target === hoveredCover) hideCoverPreview();
    event.target.outerHTML = placeholder(event.target.dataset.coverTitle);
  }
}, true);

export const anilistQuarters = {
  "冬": "WINTER",
  "春": "SPRING",
  "夏": "SUMMER",
  "秋": "FALL"
};
