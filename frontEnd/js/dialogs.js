/**
 * Shared confirmation and editing dialogs.
 * Open forms, run the supplied callback on submission, and display validation errors.
 */

import { byId } from "./ui.js";
import { quotes } from "./quotes.js";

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

let savingEdit = false;
editForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (savingEdit || !pendingEdit) return;
  const submit = editForm.querySelector('[type="submit"], .primary');
  const cancel = editForm.querySelector("[data-close-editor]");
  const error = editForm.querySelector('[role="alert"]');
  const status = editForm.querySelector('[role="status"]');
  status.textContent = quotes.saving;
  status.hidden = false;
  savingEdit = submit.disabled = cancel.disabled = true;
  error.hidden = true;
  try {
    const result = await pendingEdit(Object.fromEntries(new FormData(editForm)));
    if (result) throw new Error(result);
    editDialog.close();
  } catch (failure) {
    error.textContent = failure.message;
    error.hidden = false;
  } finally {
    status.hidden = true;
    savingEdit = submit.disabled = cancel.disabled = false;
  }
});
editDialog.addEventListener("cancel", event => { if (savingEdit) event.preventDefault(); });
editForm.addEventListener("click", event => {
  if (event.target.matches("[data-close-editor]")) editDialog.close();
});
