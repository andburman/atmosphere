import "./preview/components.css";
import { tokenize } from "./parser/tokenizer";
import { parse } from "./parser/parser";
import { expandTemplates } from "./renderer/template";
import { renderPage } from "./renderer/html";
import type { DocumentNode } from "./parser/types";

// ── DOM references ────────────────────────────

const sourceInput = document.getElementById("source-input") as HTMLTextAreaElement;
const fileInput = document.getElementById("file-input") as HTMLInputElement;
const previewContent = document.getElementById("preview-content") as HTMLDivElement;
const errorOverlay = document.getElementById("error-overlay") as HTMLDivElement;
const errorMessage = document.getElementById("error-message") as HTMLPreElement;
const pageTabs = document.getElementById("page-tabs") as HTMLDivElement;
const previewToggle = document.getElementById("preview-toggle") as HTMLButtonElement;
const styleToggle = document.getElementById("style-toggle") as HTMLButtonElement;
const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;
const app = document.getElementById("app") as HTMLDivElement;

// ── State ────────────────────────────────────

let currentAST: DocumentNode | null = null;
let currentPageIndex = 0;
let sketchMode = false;
let previewMode = false;

// ── Parse + Render Pipeline ──────────────────

function update() {
  const source = sourceInput.value;

  if (!source.trim()) {
    previewContent.innerHTML = '<p style="color: var(--text-muted); font-style: italic;">Paste .atmos source or open a file to preview</p>';
    errorOverlay.hidden = true;
    pageTabs.innerHTML = "";
    currentAST = null;
    return;
  }

  try {
    const tokens = tokenize(source);
    const result = parse(tokens);

    if (result.errors.length > 0) {
      const errText = result.errors
        .map((e) => `Line ${e.span.start.line}:${e.span.start.col}: ${e.message}`)
        .join("\n");
      showError(errText);
    } else {
      errorOverlay.hidden = true;
    }

    // Expand templates
    const { document: expanded, errors: expandErrors } = expandTemplates(result.ast);
    currentAST = expanded;

    if (expandErrors.length > 0) {
      const errText = expandErrors
        .map((e) => `Template error in ${e.componentName}: ${e.message}`)
        .join("\n");
      showError(errText);
    }

    // Render page tabs
    renderPageTabs(expanded);

    // Clamp page index
    if (currentPageIndex >= expanded.pages.length) {
      currentPageIndex = 0;
    }

    // Render current page
    if (expanded.pages.length > 0) {
      const html = renderPage(expanded.pages[currentPageIndex]);
      previewContent.innerHTML = html;
    } else {
      previewContent.innerHTML = '<p style="color: var(--text-muted); font-style: italic;">No pages found in source</p>';
    }
  } catch (e) {
    showError(e instanceof Error ? e.message : String(e));
  }
}

function showError(text: string) {
  errorMessage.textContent = text;
  errorOverlay.hidden = false;
}

function renderPageTabs(doc: DocumentNode) {
  if (doc.pages.length <= 1) {
    pageTabs.innerHTML = "";
    return;
  }

  pageTabs.innerHTML = doc.pages
    .map((page, i) => {
      const title = page.title || `Page ${i + 1}`;
      const active = i === currentPageIndex ? " atmos-tab--active" : "";
      return `<div class="atmos-tab${active}" data-page="${i}">${escapeHtml(title)}</div>`;
    })
    .join("");

  // Add click handlers
  pageTabs.querySelectorAll(".atmos-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      currentPageIndex = parseInt((tab as HTMLElement).dataset.page || "0", 10);
      update();
    });
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ── Input Handling ───────────────────────────

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

sourceInput.addEventListener("input", () => {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(update, 150);
});

// Tab key inserts 2 spaces
sourceInput.addEventListener("keydown", (e) => {
  if (e.key === "Tab") {
    e.preventDefault();
    const start = sourceInput.selectionStart;
    const end = sourceInput.selectionEnd;
    sourceInput.value =
      sourceInput.value.substring(0, start) +
      "  " +
      sourceInput.value.substring(end);
    sourceInput.selectionStart = sourceInput.selectionEnd = start + 2;
    update();
  }
});

// ── File Input ───────────────────────────────

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    sourceInput.value = reader.result as string;
    update();
  };
  reader.readAsText(file);
});

// ── Drag & Drop ──────────────────────────────

app.addEventListener("dragover", (e) => {
  e.preventDefault();
  app.classList.add("drag-over");
});

app.addEventListener("dragleave", () => {
  app.classList.remove("drag-over");
});

app.addEventListener("drop", (e) => {
  e.preventDefault();
  app.classList.remove("drag-over");

  const file = e.dataTransfer?.files[0];
  if (file && file.name.endsWith(".atmos")) {
    const reader = new FileReader();
    reader.onload = () => {
      sourceInput.value = reader.result as string;
      update();
    };
    reader.readAsText(file);
  }
});

// ── Style Toggle ────────────────────────────

styleToggle.addEventListener("click", () => {
  sketchMode = !sketchMode;
  previewContent.classList.toggle("sketch-mode", sketchMode);
  styleToggle.classList.toggle("toolbar-btn--active", sketchMode);
  styleToggle.textContent = sketchMode ? "Clean" : "Sketch";
});

// ── Preview Mode (Prototyping) ───────────────

previewToggle.addEventListener("click", () => {
  previewMode = !previewMode;
  previewContent.classList.toggle("preview-mode", previewMode);
  previewToggle.classList.toggle("toolbar-btn--active", previewMode);
  previewToggle.textContent = previewMode ? "Edit" : "Preview";
});

previewContent.addEventListener("click", (e) => {
  if (!previewMode || !currentAST) return;

  // Walk up from click target to find nearest [data-navigate-to]
  let el = e.target as HTMLElement | null;
  while (el && el !== previewContent) {
    const target = el.dataset.navigateTo;
    if (target) {
      navigateToPage(target);
      return;
    }
    el = el.parentElement;
  }
});

function navigateToPage(pageName: string) {
  if (!currentAST) return;
  const idx = currentAST.pages.findIndex(
    (p) => p.title === pageName
  );
  if (idx === -1) return;
  currentPageIndex = idx;
  update();
}

// ── Export PNG ───────────────────────────────

exportBtn.addEventListener("click", async () => {
  if (!previewContent.firstElementChild) return;
  exportBtn.textContent = "Exporting...";
  exportBtn.disabled = true;
  try {
    const { default: html2canvas } = await import("html2canvas");
    const target = previewContent.firstElementChild as HTMLElement;
    const canvas = await html2canvas(target, {
      backgroundColor: "#1A1A2E",
      scale: 2,
    });
    const link = document.createElement("a");
    link.download = "atmosphere-wireframe.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  } finally {
    exportBtn.textContent = "Export PNG";
    exportBtn.disabled = false;
  }
});

// ── JS Injection API for Claude Code ─────────

(window as unknown as Record<string, unknown>).atmosphere = {
  setSource(source: string) {
    sourceInput.value = source;
    update();
  },
  getAST() {
    return currentAST;
  },
  setSketchMode(enabled: boolean) {
    sketchMode = enabled;
    previewContent.classList.toggle("sketch-mode", sketchMode);
    styleToggle.classList.toggle("toolbar-btn--active", sketchMode);
    styleToggle.textContent = sketchMode ? "Clean" : "Sketch";
  },
  setPreviewMode(enabled: boolean) {
    previewMode = enabled;
    previewContent.classList.toggle("preview-mode", previewMode);
    previewToggle.classList.toggle("toolbar-btn--active", previewMode);
    previewToggle.textContent = previewMode ? "Edit" : "Preview";
  },
  navigateTo(pageName: string) {
    navigateToPage(pageName);
  },
};

// ── Initial state ────────────────────────────

update();
