(() => {
  "use strict";

  // ---- Frame geometry (in frame pixels; the frame artwork is 2000×2000) ----
  const FRAME_URL = "assets/frame.webp";
  const FRAME_SIZE = 2000;
  const HOLE = { x: 996, y: 984, r: 830 }; // transparent opening inside the gold ring
  const CLIP_R = HOLE.r + 20;               // draw a little under the ring so no gap shows
  const BG = "#06302f";
  const MAX_SRC = 3000;                     // downscale huge photos for smooth dragging
  const MIN_ZOOM = 1;                       // 1 = photo just covers the opening
  const START_ZOOM = 1;
  const SLACK = 0.2 * HOLE.r;               // how far (frame px) the photo may move past the ring edge
  const MAX_ZOOM = 4;

  // ---- Elements ----
  const stage = document.getElementById("stage");
  const preview = document.getElementById("preview");
  const pctx = preview.getContext("2d");
  const fileInput = document.getElementById("fileInput");
  const hintBtn = document.getElementById("hintBtn");
  const changeBtn = document.getElementById("changeBtn");
  const zoomInput = document.getElementById("zoom");
  const resetBtn = document.getElementById("resetBtn");
  const downloadBtn = document.getElementById("downloadBtn");
  const shareBtn = document.getElementById("shareBtn");
  const adjust = document.getElementById("adjust");

  // ---- State ----
  const frame = new Image();
  let photo = null;              // HTMLCanvasElement | HTMLImageElement
  const view = { zoom: 1, x: 0, y: 0 }; // x/y offset in frame px

  // ---- Rendering ----
  function baseScale() {
    if (!photo) return 1;
    return (CLIP_R * 2) / Math.min(photo.width, photo.height); // "cover" the opening
  }

  // Limit how far the photo can be dragged: up to SLACK past the ring edge on each axis.
  function clampView() {
    if (!photo) return;
    const s = baseScale() * view.zoom;
    const maxX = Math.max(0, (photo.width * s) / 2 - CLIP_R) + SLACK;
    const maxY = Math.max(0, (photo.height * s) / 2 - CLIP_R) + SLACK;
    view.x = Math.min(maxX, Math.max(-maxX, view.x));
    view.y = Math.min(maxY, Math.max(-maxY, view.y));
  }

  function render(ctx, size) {
    clampView();
    const k = size / FRAME_SIZE;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, size, size);
    ctx.scale(k, k);

    if (photo) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(HOLE.x, HOLE.y, CLIP_R, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      const s = baseScale() * view.zoom;
      ctx.translate(HOLE.x + view.x, HOLE.y + view.y);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, (-photo.width * s) / 2, (-photo.height * s) / 2, photo.width * s, photo.height * s);
      ctx.restore();
    } else {
      // Soft placeholder inside the ring
      ctx.beginPath();
      ctx.arc(HOLE.x, HOLE.y, CLIP_R, 0, Math.PI * 2);
      ctx.fillStyle = "#f4f7f6";
      ctx.fill();
    }

    if (frame.complete && frame.naturalWidth) {
      ctx.drawImage(frame, 0, 0, FRAME_SIZE, FRAME_SIZE);
    }
    ctx.restore();
  }

  let raf = 0;
  function draw() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      render(pctx, preview.width);
    });
  }

  // ---- Photo loading ----
  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      alert("Please choose an image file (JPG, PNG, WEBP…).");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      photo = downscale(img);
      resetView();
      setReady(true);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      alert("Sorry, this image couldn't be opened. Try a JPG or PNG.");
    };
    img.src = url;
  }

  function downscale(img) {
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (longest <= MAX_SRC) return img;
    const r = MAX_SRC / longest;
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * r);
    c.height = Math.round(img.naturalHeight * r);
    const cx = c.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  function setReady(on) {
    stage.classList.toggle("has-photo", on);
    adjust.setAttribute("aria-disabled", String(!on));
    [zoomInput, resetBtn, downloadBtn, shareBtn].forEach((el) => (el.disabled = !on));
    changeBtn.textContent = on ? "Change photo" : "Upload photo";
  }

  function resetView() {
    view.zoom = START_ZOOM;
    view.x = 0;
    view.y = 0;
    zoomInput.value = String(START_ZOOM);
    draw();
  }

  function setZoom(z) {
    view.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    zoomInput.value = String(view.zoom);
    draw();
  }

  const openPicker = () => fileInput.click();
  hintBtn.addEventListener("click", openPicker);
  changeBtn.addEventListener("click", openPicker);
  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files[0]);
    fileInput.value = "";
  });

  // Drag & drop
  ["dragenter", "dragover"].forEach((t) =>
    stage.addEventListener(t, (e) => {
      e.preventDefault();
      stage.classList.add("drag-over");
    })
  );
  ["dragleave", "drop"].forEach((t) =>
    stage.addEventListener(t, (e) => {
      e.preventDefault();
      stage.classList.remove("drag-over");
    })
  );
  stage.addEventListener("drop", (e) => loadFile(e.dataTransfer.files[0]));

  // Paste from clipboard
  window.addEventListener("paste", (e) => {
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (item) loadFile(item.getAsFile());
  });

  // ---- Controls ----
  zoomInput.addEventListener("input", () => setZoom(parseFloat(zoomInput.value)));
  resetBtn.addEventListener("click", resetView);

  // ---- Pan / pinch / wheel ----
  const pointers = new Map();
  let pinchStart = null;

  const toFrame = () => FRAME_SIZE / preview.getBoundingClientRect().width;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  preview.addEventListener("pointerdown", (e) => {
    if (!photo) {
      openPicker();
      return;
    }
    preview.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.classList.add("dragging");
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = { d: dist(a, b), zoom: view.zoom };
    }
  });

  preview.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !photo) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);

    if (pointers.size === 1) {
      const f = toFrame();
      view.x += (cur.x - prev.x) * f;
      view.y += (cur.y - prev.y) * f;
      draw();
    } else if (pointers.size === 2 && pinchStart) {
      const [a, b] = [...pointers.values()];
      setZoom(pinchStart.zoom * (dist(a, b) / pinchStart.d));
      // move with the midpoint as well
      const f = toFrame() / 2;
      view.x += (cur.x - prev.x) * f;
      view.y += (cur.y - prev.y) * f;
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (pointers.size === 0) stage.classList.remove("dragging");
  };
  preview.addEventListener("pointerup", endPointer);
  preview.addEventListener("pointercancel", endPointer);

  preview.addEventListener(
    "wheel",
    (e) => {
      if (!photo) return;
      e.preventDefault();
      setZoom(view.zoom * Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false }
  );

  // Keyboard nudging for accessibility
  preview.tabIndex = 0;
  preview.addEventListener("keydown", (e) => {
    if (!photo) return;
    const step = e.shiftKey ? 50 : 10;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      view.x += moves[e.key][0];
      view.y += moves[e.key][1];
      draw();
      e.preventDefault();
    } else if (e.key === "+" || e.key === "=") setZoom(view.zoom * 1.05);
    else if (e.key === "-") setZoom(view.zoom / 1.05);
  });

  // ---- Export ----
  function exportBlob() {
    const c = document.createElement("canvas");
    c.width = c.height = FRAME_SIZE;
    render(c.getContext("2d"), FRAME_SIZE);
    return new Promise((resolve) => c.toBlob(resolve, "image/jpeg", 0.92));
  }

  const FILE_NAME = "ABC-28th-Anniversary.jpg";

  downloadBtn.addEventListener("click", async () => {
    downloadBtn.disabled = true;
    downloadBtn.textContent = "Preparing…";
    try {
      const blob = await exportBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILE_NAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.textContent = "Download poster";
    }
  });

  // Native share sheet (mostly mobile) when files can be shared
  if (navigator.canShare && navigator.canShare({ files: [new File([""], "x.jpg", { type: "image/jpeg" })] })) {
    shareBtn.hidden = false;
    shareBtn.addEventListener("click", async () => {
      const blob = await exportBlob();
      const file = new File([blob], FILE_NAME, { type: "image/jpeg" });
      try {
        await navigator.share({ files: [file], title: "ABC 28th Anniversary" });
      } catch (_) {
        /* user cancelled */
      }
    });
  }

  // ---- Boot ----
  frame.onload = draw;
  frame.src = FRAME_URL;
  draw();
})();
