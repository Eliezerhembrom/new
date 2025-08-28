/*
  Bible PDF Reader - Vanilla JS implementation
  - Responsive viewer that displays pages as images
  - Sliding sidebar with book/chapter selection
  - Swipe/keyboard navigation
  - Screenshot mode with selection and preview (Save/Copy/Cancel)
  - Smooth animations and overlay focus management
*/

(function () {
  "use strict";

  // -----------------------------
  // Utility helpers
  // -----------------------------
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function createSvgDataUrl({ width, height, title, subtitle, footer }) {
    const safe = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#eef2f7"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><g font-family="ui-sans-serif, Segoe UI, Roboto, Arial" fill="#0b1220"><text x="50%" y="12%" text-anchor="middle" font-size="28" font-weight="700">${safe(title)}</text><text x="50%" y="20%" text-anchor="middle" font-size="18" fill="#334155">${safe(subtitle)}</text><rect x="7%" y="26%" width="86%" height="64%" fill="#ffffff" stroke="#cbd5e1"/><text x="10%" y="34%" font-size="14" fill="#1f2937">This is a placeholder Bible page image.</text><text x="10%" y="40%" font-size="14" fill="#1f2937">Replace with real page images if available.</text><text x="50%" y="94%" text-anchor="middle" font-size="12" fill="#475569">${safe(footer)}</text></g></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyBlobToClipboard(blob) {
    if (!navigator.clipboard || !window.ClipboardItem) {
      return false;
    }
    try {
      const item = new ClipboardItem({ [blob.type]: blob });
      await navigator.clipboard.write([item]);
      return true;
    } catch (e) {
      return false;
    }
  }

  // -----------------------------
  // Data model
  // -----------------------------
  // For demo purposes, generate a small set of books/chapters and map to page indexes.
  // In a real app, replace this with a mapping to actual image file URLs.

  const BOOKS = [
    { id: "Genesis", chapters: 5 },
    { id: "Exodus", chapters: 5 },
    { id: "Psalms", chapters: 5 },
    { id: "Matthew", chapters: 5 },
    { id: "John", chapters: 5 }
  ];

  // Build a mapping from book+chapter -> page index
  const bookChapterToPageIndex = new Map();
  const pages = [];

  (function buildPages() {
    let pageIndex = 0;
    for (const book of BOOKS) {
      for (let chapter = 1; chapter <= book.chapters; chapter++) {
        bookChapterToPageIndex.set(`${book.id}|${chapter}`, pageIndex);
        // Create a placeholder image per page
        const src = createSvgDataUrl({
          width: 1024,
          height: 1400,
          title: book.id,
          subtitle: `Chapter ${chapter}`,
          footer: `Page ${pageIndex + 1}`
        });
        pages.push({ src, bookId: book.id, chapter, index: pageIndex });
        pageIndex++;
      }
    }
  })();

  // -----------------------------
  // State
  // -----------------------------
  const state = {
    currentPageIndex: 0,
    isSidebarOpen: false,
    isScreenshotMode: false,
    isDraggingSelection: false,
    dragStart: { x: 0, y: 0 },
    dragEnd: { x: 0, y: 0 },
    swipeStartX: 0,
    swipeStartY: 0,
    swipeActive: false
  };

  // -----------------------------
  // DOM references
  // -----------------------------
  const refs = {};

  function cacheRefs() {
    refs.toolbar = document.querySelector(".toolbar");
    refs.viewer = document.getElementById("viewer");
    refs.pageImage = document.getElementById("pageImage");
    refs.sidebar = document.getElementById("sidebar");
    refs.overlay = document.getElementById("overlay");
    refs.menuButton = document.getElementById("menuButton");
    refs.bookSelect = document.getElementById("bookSelect");
    refs.chapterSelect = document.getElementById("chapterSelect");
    refs.goButton = document.getElementById("goButton");
    refs.screenshotToggle = document.getElementById("screenshotToggle");
    refs.selection = document.getElementById("selection");
    refs.previewModal = document.getElementById("previewModal");
    refs.previewImage = document.getElementById("previewImage");
    refs.saveImage = document.getElementById("saveImage");
    refs.copyImage = document.getElementById("copyImage");
    refs.cancelPreview = document.getElementById("cancelPreview");
  }

  // -----------------------------
  // Initialization
  // -----------------------------
  function init() {
    cacheRefs();
    wireUi();
    populateBooks();
    populateChapters(BOOKS[0].id);
    safeGoToPage(0);
    handleResize();
    // Image error handling
    refs.pageImage.addEventListener("error", () => {
      const fallback = createSvgDataUrl({
        width: 1024,
        height: 1400,
        title: "Image unavailable",
        subtitle: "Falling back to placeholder",
        footer: `Page ${state.currentPageIndex + 1}`
      });
      refs.pageImage.src = fallback;
    });
  }

  function wireUi() {
    // Menu button toggles sidebar
    refs.menuButton.addEventListener("click", () => toggleSidebar(!state.isSidebarOpen));
    refs.overlay.addEventListener("click", () => toggleSidebar(false));

    // Book/Chapter selects
    refs.bookSelect.addEventListener("change", () => {
      const bookId = refs.bookSelect.value;
      populateChapters(bookId);
    });
    refs.goButton.addEventListener("click", () => {
      const targetBook = refs.bookSelect.value;
      const targetChapter = parseInt(refs.chapterSelect.value, 10);
      goToBookChapter(targetBook, targetChapter);
    });

    // Screenshot toggle
    refs.screenshotToggle.addEventListener("click", () => toggleScreenshot(!state.isScreenshotMode));

    // Selection drag in screenshot mode
    refs.viewer.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });

    // Swipe navigation (same pointer events)

    // Keyboard navigation and escape handling
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (state.isSidebarOpen) toggleSidebar(false);
        if (state.isScreenshotMode) toggleScreenshot(false);
        if (!refs.previewModal.hasAttribute("hidden")) closePreview();
      } else if (e.key === "ArrowRight") {
        goNext();
      } else if (e.key === "ArrowLeft") {
        goPrev();
      }
    });

    // Preview modal actions
    refs.saveImage.addEventListener("click", onSavePreview);
    refs.copyImage.addEventListener("click", onCopyPreview);
    refs.cancelPreview.addEventListener("click", closePreview);

    // Resize
    window.addEventListener("resize", handleResize);
  }

  // -----------------------------
  // Sidebar & overlay
  // -----------------------------
  function toggleSidebar(open) {
    state.isSidebarOpen = !!open;
    refs.sidebar.classList.toggle("open", state.isSidebarOpen);
    refs.sidebar.setAttribute("aria-hidden", String(!state.isSidebarOpen));
    refs.overlay.hidden = !state.isSidebarOpen;
    refs.overlay.classList.toggle("show", state.isSidebarOpen);
    refs.menuButton.classList.toggle("active", state.isSidebarOpen);
    refs.menuButton.setAttribute("aria-expanded", String(state.isSidebarOpen));
    const iconEl = refs.menuButton.querySelector(".fab__icon");
    if (iconEl) {
      iconEl.textContent = state.isSidebarOpen ? "✕" : "☰";
    }
  }

  function populateBooks() {
    refs.bookSelect.innerHTML = "";
    for (const book of BOOKS) {
      const opt = document.createElement("option");
      opt.value = book.id;
      opt.textContent = book.id;
      refs.bookSelect.appendChild(opt);
    }
    refs.bookSelect.value = BOOKS[0].id;
  }

  function populateChapters(bookId) {
    const book = BOOKS.find((b) => b.id === bookId);
    refs.chapterSelect.innerHTML = "";
    if (!book) return;
    for (let i = 1; i <= book.chapters; i++) {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `Chapter ${i}`;
      refs.chapterSelect.appendChild(opt);
    }
    refs.chapterSelect.value = "1";
  }

  function goToBookChapter(bookId, chapter) {
    const key = `${bookId}|${chapter}`;
    if (!bookChapterToPageIndex.has(key)) return;
    const index = bookChapterToPageIndex.get(key);
    safeGoToPage(index);
    toggleSidebar(false);
  }

  // -----------------------------
  // Page rendering & navigation
  // -----------------------------
  function safeGoToPage(index) {
    const clamped = clamp(index, 0, pages.length - 1);
    state.currentPageIndex = clamped;
    renderPage(clamped);
  }

  function renderPage(index) {
    const page = pages[index];
    if (!page) return;
    // Set a temporary transparent pixel to force onload/onerror sequencing
    refs.pageImage.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    // Assign after microtask to ensure onload fires
    queueMicrotask(() => {
      refs.pageImage.src = page.src;
    });
    refs.pageImage.alt = `${page.bookId} Chapter ${page.chapter}, Page ${index + 1}`;
  }

  function goNext() { safeGoToPage(state.currentPageIndex + 1); }
  function goPrev() { safeGoToPage(state.currentPageIndex - 1); }

  // -----------------------------
  // Pointer handling for swipe and selection
  // -----------------------------
  function onPointerDown(e) {
    // Ignore if sidebar open
    if (state.isSidebarOpen) return;

    state.swipeActive = true;
    state.swipeStartX = e.clientX;
    state.swipeStartY = e.clientY;

    if (state.isScreenshotMode) {
      state.isDraggingSelection = true;
      const rect = refs.viewer.getBoundingClientRect();
      state.dragStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      state.dragEnd = { ...state.dragStart };
      updateSelectionRect();
      refs.selection.hidden = false;
      refs.viewer.style.cursor = "crosshair";
    }
  }

  function onPointerMove(e) {
    if (!state.swipeActive) return;
    if (state.isScreenshotMode && state.isDraggingSelection) {
      const rect = refs.viewer.getBoundingClientRect();
      state.dragEnd = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      updateSelectionRect();
      return;
    }
  }

  function onPointerUp(e) {
    if (!state.swipeActive) return;

    const dx = e.clientX - state.swipeStartX;
    const dy = e.clientY - state.swipeStartY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (state.isScreenshotMode && state.isDraggingSelection) {
      state.isDraggingSelection = false;
      refs.viewer.style.cursor = "default";
      // If selection is too small, cancel silently
      const { width, height } = currentSelectionRect();
      if (width < 12 || height < 12) {
        refs.selection.hidden = true;
        state.swipeActive = false;
        return;
      }
      // Create preview from selection
      createSelectionPreview().then((result) => {
        if (!result) {
          refs.selection.hidden = true;
          return;
        }
        const { blob, url } = result;
        refs.previewImage.src = url;
        openPreview();
        // Store for actions
        refs.previewImage.dataset.blobUrl = url;
        // Save temporarily for actions
        refs.previewImage._blob = blob;
      });
      state.swipeActive = false;
      return;
    }

    // Swipe left/right if horizontal movement dominates
    const SWIPE_THRESHOLD = 40;
    if (absDx > absDy && absDx > SWIPE_THRESHOLD) {
      if (dx < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
    state.swipeActive = false;
  }

  function updateSelectionRect() {
    const { x, y, width, height } = currentSelectionRect();
    refs.selection.style.left = `${x}px`;
    refs.selection.style.top = `${y}px`;
    refs.selection.style.width = `${width}px`;
    refs.selection.style.height = `${height}px`;
  }

  function currentSelectionRect() {
    const x = Math.min(state.dragStart.x, state.dragEnd.x);
    const y = Math.min(state.dragStart.y, state.dragEnd.y);
    const width = Math.abs(state.dragEnd.x - state.dragStart.x);
    const height = Math.abs(state.dragEnd.y - state.dragStart.y);
    return { x, y, width, height };
  }

  async function createSelectionPreview() {
    // Translate selection from viewer coords to image natural coords
    const img = refs.pageImage;
    if (!img.complete) {
      await img.decode().catch(() => {});
    }

    const viewerRect = refs.viewer.getBoundingClientRect();
    const imgRect = img.getBoundingClientRect();
    // If image not visible, bail
    if (imgRect.width === 0 || imgRect.height === 0) return null;

    const { x, y, width, height } = currentSelectionRect();

    // Compute selection relative to image rect
    const selLeft = clamp(x + viewerRect.left - imgRect.left, 0, imgRect.width);
    const selTop = clamp(y + viewerRect.top - imgRect.top, 0, imgRect.height);
    const selWidth = clamp(width, 0, imgRect.width - selLeft);
    const selHeight = clamp(height, 0, imgRect.height - selTop);

    if (selWidth < 2 || selHeight < 2) return null;

    // Scale to natural image size
    const scaleX = img.naturalWidth / imgRect.width;
    const scaleY = img.naturalHeight / imgRect.height;

    const sx = Math.round(selLeft * scaleX);
    const sy = Math.round(selTop * scaleY);
    const sw = Math.round(selWidth * scaleX);
    const sh = Math.round(selHeight * scaleY);

    // Draw to canvas
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");

    // Load the same image source into an Image for canvas
    const srcImg = new Image();
    srcImg.crossOrigin = "anonymous"; // in case of external images
    srcImg.src = img.src;
    await new Promise((resolve) => {
      srcImg.onload = resolve;
      srcImg.onerror = resolve; // resolve anyway to avoid hanging
    });

    try {
      ctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);
    } catch (_) {
      // Drawing might fail due to tainted canvas; in that case, bail gracefully
      return null;
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png", 0.95));
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    return { blob, url };
  }

  function openPreview() {
    refs.previewModal.hidden = false;
    // trigger show animation on next frame
    requestAnimationFrame(() => refs.previewModal.classList.add("show"));
    refs.selection.hidden = true;
  }

  function closePreview() {
    refs.previewModal.classList.remove("show");
    // Give the animation a moment then hide
    setTimeout(() => {
      const url = refs.previewImage.dataset.blobUrl;
      if (url) URL.revokeObjectURL(url);
      refs.previewImage.removeAttribute("src");
      refs.previewModal.hidden = true;
    }, 180);
  }

  function toggleScreenshot(on) {
    state.isScreenshotMode = !!on;
    refs.screenshotToggle.setAttribute("aria-pressed", String(state.isScreenshotMode));
    refs.viewer.style.cursor = state.isScreenshotMode ? "crosshair" : "default";
    if (!state.isScreenshotMode) {
      refs.selection.hidden = true;
      state.isDraggingSelection = false;
    }
  }

  async function onSavePreview() {
    const blob = refs.previewImage._blob;
    if (!blob) return closePreview();
    downloadBlob(blob, `bible-screenshot-${Date.now()}.png`);
    closePreview();
  }

  async function onCopyPreview() {
    const blob = refs.previewImage._blob;
    if (!blob) return closePreview();
    const ok = await copyBlobToClipboard(blob);
    if (!ok) {
      // Fallback: download instead
      downloadBlob(blob, `bible-screenshot-${Date.now()}.png`);
    }
    closePreview();
  }

  function handleResize() {
    // No-op: CSS handles responsive layout. This function is reserved for future adjustments.
  }

  // -----------------------------
  // Public navigation
  // -----------------------------
  // Expose next/prev for potential debugging
  window.__bibleReader = { next: goNext, prev: goPrev, goto: safeGoToPage };

  // Init on DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

