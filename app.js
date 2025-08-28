(() => {
  const DEFAULT_PDF_URL = 'assets/bible.pdf';

  // Elements
  const menuButton = document.getElementById('menuButton');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('overlay');
  const screenshotToggle = document.getElementById('screenshotToggle');
  const bookSelect = document.getElementById('bookSelect');
  const chapterSelect = document.getElementById('chapterSelect');
  const goButton = document.getElementById('goButton');
  const viewer = document.getElementById('viewer');
  const message = document.getElementById('message');
  const pdfCanvas = document.getElementById('pdfCanvas');
  const selectionCanvas = document.getElementById('selectionCanvas');
  const modal = document.getElementById('screenshotModal');
  const modalClose = document.getElementById('modalClose');
  const modalCancel = document.getElementById('cancelScreenshot');
  const saveScreenshot = document.getElementById('saveScreenshot');
  const copyScreenshot = document.getElementById('copyScreenshot');
  const screenshotPreview = document.getElementById('screenshotPreview');

  const pdfContext = pdfCanvas.getContext('2d');
  const selectionContext = selectionCanvas.getContext('2d');

  const state = {
    pdfDoc: null,
    currentPage: 1,
    isSidebarOpen: false,
    isScreenshotMode: false,
    isRendering: false,
    lastRenderToken: 0,
    swipeStartX: null,
    swipeStartY: null,
    selection: null, // { x, y, w, h } in CSS pixels
    lastImageDataUrl: null
  };

  async function loadChapterPageMapFromJson() {
    try {
      const res = await fetch('bible_mapping.json', { cache: 'no-store' });
      if (!res.ok) return;
      const raw = await res.json();
      if (window.setChapterPageMap) {
        window.setChapterPageMap(raw);
      }
    } catch (e) {
      // ignore; mapping is optional
    }
  }

  function showMessage(text, timeout = 2200) {
    message.textContent = text;
    message.hidden = false;
    clearTimeout(showMessage._t);
    showMessage._t = setTimeout(() => (message.hidden = true), timeout);
  }

  function toggleSidebar(force) {
    const open = force !== undefined ? !!force : !state.isSidebarOpen;
    state.isSidebarOpen = open;
    sidebar.classList.toggle('open', open);
    sidebar.setAttribute('aria-hidden', String(!open));
    overlay.classList.toggle('show', open);
    overlay.setAttribute('aria-hidden', String(!open));
    menuButton.classList.toggle('active', open);
  }

  function populateBooks() {
    bookSelect.innerHTML = '';
    for (const b of window.BIBLE_BOOKS) {
      const opt = document.createElement('option');
      opt.value = b.name;
      opt.textContent = b.name;
      bookSelect.appendChild(opt);
    }
    populateChapters(bookSelect.value);
  }

  function populateChapters(bookName) {
    chapterSelect.innerHTML = '';
    const count = window.getChaptersForBook(bookName) || 1;
    for (let i = 1; i <= count; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = String(i);
      chapterSelect.appendChild(opt);
    }
  }

  async function loadPdf(url) {
    if (!window['pdfjsLib']) {
      showMessage('PDF.js not loaded');
      return;
    }
    try {
      const loadingTask = pdfjsLib.getDocument(url);
      const pdf = await loadingTask.promise;
      state.pdfDoc = pdf;
      state.currentPage = 1;
      await renderCurrentPage();
      showMessage('PDF loaded');
    } catch (err) {
      console.error(err);
      state.pdfDoc = null;
      state.currentPage = 1;
      clearCanvas();
      showMessage('Could not load PDF. Place \'assets/bible.pdf\' or update path.');
    }
  }

  function clearCanvas() {
    pdfContext.clearRect(0, 0, pdfCanvas.width, pdfCanvas.height);
  }

  async function renderCurrentPage() {
    if (!state.pdfDoc) return;
    if (state.isRendering) {
      state.lastRenderToken++;
    }
    const token = ++state.lastRenderToken;
    state.isRendering = true;
    const page = await state.pdfDoc.getPage(state.currentPage);
    if (token !== state.lastRenderToken) return; // canceled

    const container = viewer.getBoundingClientRect();
    const baseViewport = page.getViewport({ scale: 1.0 });
    const maxWidth = Math.min(container.width - 24, baseViewport.width); // limit zoom-in when container smaller
    const widthScale = Math.max(0.1, (container.width - 24) / baseViewport.width);
    const heightScale = Math.max(0.1, (container.height - 24) / baseViewport.height);
    const scale = Math.min(widthScale, heightScale);
    const deviceScale = scale * (window.devicePixelRatio || 1);
    const viewport = page.getViewport({ scale: deviceScale });

    pdfCanvas.width = Math.floor(viewport.width);
    pdfCanvas.height = Math.floor(viewport.height);
    pdfCanvas.style.width = Math.floor(viewport.width / (window.devicePixelRatio || 1)) + 'px';
    pdfCanvas.style.height = Math.floor(viewport.height / (window.devicePixelRatio || 1)) + 'px';

    selectionCanvas.width = pdfCanvas.width;
    selectionCanvas.height = pdfCanvas.height;
    selectionCanvas.style.width = pdfCanvas.style.width;
    selectionCanvas.style.height = pdfCanvas.style.height;

    const renderContext = { canvasContext: pdfContext, viewport };
    await page.render(renderContext).promise;
    state.isRendering = false;
  }

  function goToPage(pageNumber) {
    if (!state.pdfDoc) return;
    const num = Math.max(1, Math.min(pageNumber, state.pdfDoc.numPages));
    if (num === state.currentPage) return;
    state.currentPage = num;
    renderCurrentPage();
  }

  function nextPage() { if (state.pdfDoc) goToPage(state.currentPage + 1); }
  function prevPage() { if (state.pdfDoc) goToPage(state.currentPage - 1); }

  // Gestures (swipe)
  function onPointerDown(e) {
    if (state.isSidebarOpen) return;
    const p = getPoint(e);
    state.swipeStartX = p.x;
    state.swipeStartY = p.y;
  }
  function onPointerMove(e) {
    // no-op for now (we can show hint)
  }
  function onPointerUp(e) {
    if (state.isSidebarOpen) return;
    if (state.swipeStartX == null) return;
    const p = getPoint(e);
    const dx = p.x - state.swipeStartX;
    const dy = p.y - state.swipeStartY;
    state.swipeStartX = null;
    state.swipeStartY = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) nextPage(); else prevPage();
    }
  }

  function getPoint(e) {
    if (e.touches && e.touches[0]) return { x: e.touches[0].clientX, y: e.touches[0].clientY };
    if (e.changedTouches && e.changedTouches[0]) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    return { x: e.clientX, y: e.clientY };
  }

  // Screenshot Mode
  function setScreenshotMode(on) {
    state.isScreenshotMode = on;
    screenshotToggle.setAttribute('aria-pressed', String(on));
    selectionCanvas.hidden = !on;
    selectionCanvas.style.pointerEvents = on ? 'auto' : 'none';
    if (!on) {
      clearSelectionOverlay();
    }
  }

  function clearSelectionOverlay() {
    selectionContext.clearRect(0, 0, selectionCanvas.width, selectionCanvas.height);
    state.selection = null;
  }

  function drawSelectionRect(rect) {
    const dpr = window.devicePixelRatio || 1;
    selectionContext.clearRect(0, 0, selectionCanvas.width, selectionCanvas.height);
    selectionContext.save();
    selectionContext.strokeStyle = '#1dd1a1';
    selectionContext.lineWidth = Math.max(2, 2 * dpr);
    selectionContext.fillStyle = 'rgba(29, 209, 161, 0.15)';
    selectionContext.setLineDash([6 * dpr, 6 * dpr]);
    selectionContext.strokeRect(rect.x * dpr, rect.y * dpr, rect.w * dpr, rect.h * dpr);
    selectionContext.fillRect(rect.x * dpr, rect.y * dpr, rect.w * dpr, rect.h * dpr);
    selectionContext.restore();
  }

  function onSelectionPointerDown(e) {
    if (!state.isScreenshotMode) return;
    const rect = pdfCanvas.getBoundingClientRect();
    const p = getPoint(e);
    const x = Math.max(0, p.x - rect.left);
    const y = Math.max(0, p.y - rect.top);
    state.selection = { x, y, w: 0, h: 0, startX: x, startY: y };
    selectionCanvas.setPointerCapture?.(e.pointerId || 1);
  }
  function onSelectionPointerMove(e) {
    if (!state.isScreenshotMode || !state.selection) return;
    const rect = pdfCanvas.getBoundingClientRect();
    const p = getPoint(e);
    const x = Math.min(rect.width, Math.max(0, p.x - rect.left));
    const y = Math.min(rect.height, Math.max(0, p.y - rect.top));
    const sx = state.selection.startX;
    const sy = state.selection.startY;
    const sel = {
      x: Math.min(sx, x),
      y: Math.min(sy, y),
      w: Math.abs(x - sx),
      h: Math.abs(y - sy)
    };
    state.selection = { ...state.selection, ...sel };
    drawSelectionRect(sel);
  }
  function onSelectionPointerUp() {
    if (!state.isScreenshotMode || !state.selection) return;
    const { x, y, w, h } = state.selection;
    if (w < 4 || h < 4) {
      clearSelectionOverlay();
      showMessage('Selection too small');
      return;
    }
    cropSelectionToImage();
  }

  function cropSelectionToImage() {
    const dpr = window.devicePixelRatio || 1;
    const { x, y, w, h } = state.selection;
    const sx = Math.round(x * dpr);
    const sy = Math.round(y * dpr);
    const sw = Math.round(w * dpr);
    const sh = Math.round(h * dpr);
    const tmp = document.createElement('canvas');
    tmp.width = sw;
    tmp.height = sh;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(pdfCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    const url = tmp.toDataURL('image/png');
    state.lastImageDataUrl = url;
    screenshotPreview.src = url;
    showModal(true);
  }

  function showModal(on) {
    modal.classList.toggle('show', on);
    modal.setAttribute('aria-hidden', String(!on));
  }

  function downloadDataUrl(dataUrl, fileName) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function copyDataUrlToClipboard(dataUrl) {
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);
      showMessage('Copied screenshot');
    } catch (e) {
      console.error(e);
      showMessage('Copy failed');
    }
  }

  function onGo() {
    const book = bookSelect.value;
    const chapter = Number(chapterSelect.value || '1');
    if (!book || !chapter) return;
    const total = state.pdfDoc?.numPages || Infinity;
    const page = window.mapBookChapterToPage(book, chapter, total);
    if (state.pdfDoc) {
      goToPage(page);
      toggleSidebar(false);
    } else {
      showMessage('PDF not loaded');
    }
  }

  function onResize() {
    renderCurrentPage();
  }

  // Events
  menuButton.addEventListener('click', () => toggleSidebar());
  overlay.addEventListener('click', () => toggleSidebar(false));
  bookSelect.addEventListener('change', (e) => populateChapters(e.target.value));
  goButton.addEventListener('click', onGo);
  screenshotToggle.addEventListener('click', () => setScreenshotMode(!state.isScreenshotMode));

  viewer.addEventListener('pointerdown', onPointerDown);
  viewer.addEventListener('pointermove', onPointerMove);
  viewer.addEventListener('pointerup', onPointerUp);
  viewer.addEventListener('touchstart', onPointerDown, { passive: true });
  viewer.addEventListener('touchend', onPointerUp, { passive: true });

  selectionCanvas.addEventListener('pointerdown', onSelectionPointerDown);
  selectionCanvas.addEventListener('pointermove', onSelectionPointerMove);
  selectionCanvas.addEventListener('pointerup', onSelectionPointerUp);
  selectionCanvas.addEventListener('touchstart', onSelectionPointerDown, { passive: true });
  selectionCanvas.addEventListener('touchmove', onSelectionPointerMove, { passive: true });
  selectionCanvas.addEventListener('touchend', onSelectionPointerUp, { passive: true });

  modalClose.addEventListener('click', () => showModal(false));
  modalCancel.addEventListener('click', () => { showModal(false); clearSelectionOverlay(); });
  saveScreenshot.addEventListener('click', () => {
    if (state.lastImageDataUrl) downloadDataUrl(state.lastImageDataUrl, `bible-screenshot-p${state.currentPage}.png`);
  });
  copyScreenshot.addEventListener('click', () => {
    if (state.lastImageDataUrl) copyDataUrlToClipboard(state.lastImageDataUrl);
  });

  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.isSidebarOpen) toggleSidebar(false);
      if (modal.classList.contains('show')) showModal(false);
    }
    if (e.key === 'ArrowLeft') prevPage();
    if (e.key === 'ArrowRight') nextPage();
  });

  // Init
  populateBooks();
  toggleSidebar(false);
  setScreenshotMode(false);
  // Load mapping and PDF in parallel (mapping is optional)
  loadChapterPageMapFromJson();
  loadPdf(DEFAULT_PDF_URL);
})();

