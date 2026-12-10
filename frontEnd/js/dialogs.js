import { byId } from "./ui.js";

const confirmDialog = document.querySelector("#confirm");
const editDialog = document.querySelector("#edit");
const editForm = document.querySelector("#edit-form");
let pendingConfirmation;
let pendingEdit;

export function confirm(title, description, label, callback, destructive = true) {
  document.querySelector("#confirm-title").textContent = title;
  document.querySelector("#confirm-copy").textContent = description;
  const button = document.querySelector("#confirm-action");
  button.textContent = label;
  button.className = destructive ? "danger" : "primary";
  pendingConfirmation = callback;
  confirmDialog.returnValue = "cancel";
  confirmDialog.showModal();
  confirmDialog.querySelector('[value="cancel"]').focus();
}

confirmDialog.addEventListener("close", () => {
  const callback = pendingConfirmation;
  pendingConfirmation = null;
  if (confirmDialog.returnValue === "confirm") callback?.();
});

export function openEditor(title, fields, callback) {
  document.querySelector("#edit-title").textContent = title;
  byId("edit-fields").innerHTML = fields;
  editForm.querySelector('[role="alert"]').hidden = true;
  pendingEdit = callback;
  editDialog.showModal();
}

editForm.addEventListener("submit", event => {
  event.preventDefault();
  const result = pendingEdit(Object.fromEntries(new FormData(editForm)));
  if (result) {
    const error = editForm.querySelector('[role="alert"]');
    error.textContent = result;
    error.hidden = false;
    return;
  }
  editDialog.close();
});
editForm.addEventListener("click", event => {
  if (event.target.matches("[data-close-editor]")) editDialog.close();
});
