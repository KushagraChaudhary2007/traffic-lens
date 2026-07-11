"use strict";

function createToastContainer() {
  const container = document.createElement("div");

  container.className = "toast-container";
  container.setAttribute("aria-live", "polite");
  container.setAttribute("aria-atomic", "true");
  document.body.append(container);

  return container;
}

function showToast(message, type = "info") {
  const container = document.querySelector(".toast-container") || createToastContainer();
  const toast = document.createElement("div");

  toast.className = `toast toast--${type}`;
  toast.textContent = message;
  container.append(toast);

  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
  }, 4200);
}

window.showToast = showToast;

document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.querySelector(".theme-toggle");
  const savedTheme = localStorage.getItem("traffic-lens-theme");

  if (savedTheme === "dark") {
    document.body.classList.add("dark");
  }

  function syncToggle() {
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(document.body.classList.contains("dark")));
    }
  }

  toggle?.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    localStorage.setItem(
      "traffic-lens-theme",
      document.body.classList.contains("dark") ? "dark" : "light",
    );
    syncToggle();
  });

  syncToggle();
});
