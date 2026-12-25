(() => {
  const VIRTUAL_H = 1000;
  const MAX_VY = 270;
  const MAX_VY_UP = 300;
  const RESPONSE = 22;
  const RESPONSE_UP = 24;
  const NEEDLE_REACH = 200;
  const HEAD_RATIO = 0.57;
  const THREAD_WIDTH = 2.35;
  const THREAD_R = THREAD_WIDTH / 2;
  const PX_PER_MM = 6.15;
  const STEP = 1 / 180;

  const frame = document.getElementById("frame");
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const countEl = document.getElementById("count");
  const mmEl = document.getElementById("mm");
  const pauseBtn = document.getElementById("pause");
  const hintEl = document.getElementById("hint");
  const gameOverEl = document.getElementById("gameover");
  const mountains = new Image();
  mountains.src = "MOUNTAINS.png";
  const MOUNTAIN_ALPHA = 0.08;
  const MOUNTAIN_PARALLAX = 0.4;

  let vW = 460;
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;

  let state = "ready";
  let head = { x: 0, y: 460 };
  let vy = 0;
  let score = 0;
  let points = [];
  let needles = [];
  let particles = [];
  let spawnX = 0;
  let needleIndex = 0;
  let lastCy = 480;
  let shake = 0;
  let accum = 0;
  let lastTime = 0;
  let canRestart = false;
  const pointers = new Set();

  function eyeMm(index) {
    return Math.max(6, 23 - Math.floor(index / 6));
  }

  function scrollSpeed(passed) {
    const t = Math.min(1, passed / 42);
    return vW * (0.252 + t * 0.163);
  }

  function gapSeconds(index) {
    const t = Math.min(1, index / 36);
    return 2.05 - t * 0.5;
  }

  function gapDistance(index) {
    return scrollSpeed(index) * gapSeconds(index);
  }

  function layout() {
    const rect = frame.getBoundingClientRect();
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    vW = VIRTUAL_H * (cssW / cssH);
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  function metalGradient(x0, x1) {
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, "#3c3c3c");
    g.addColorStop(0.16, "#a9a9a9");
    g.addColorStop(0.34, "#f4f4f4");
    g.addColorStop(0.46, "#ffffff");
    g.addColorStop(0.58, "#cfcfcf");
    g.addColorStop(0.8, "#7d7d7d");
    g.addColorStop(1, "#2f2f2f");
    return g;
  }

  function makeNeedle(x, index, prevCy, maxDelta) {
    const mm = eyeMm(index);
    const eyeH = mm * PX_PER_MM;
    const ry = eyeH / 2;
    const rx = Math.max(3, ry * 0.155);
    const headHalf = rx + Math.max(2.5, ry * 0.055);
    const shaftHalf = headHalf * 0.56;
    const topCap = ry * 0.62;
    // Keep the eye below the score, which sits in the top-right corner.
    const minCy = Math.max(topCap + ry + 16, 168 + ry);
    const maxCy = VIRTUAL_H - ry - 48;
    let lo = minCy;
    let hi = maxCy;
    if (prevCy != null && maxDelta > 0) {
      lo = Math.max(minCy, prevCy - maxDelta);
      hi = Math.min(maxCy, prevCy + maxDelta);
    }
    if (hi - lo < 30) {
      const mid = (lo + hi) / 2;
      lo = Math.max(minCy, mid - 15);
      hi = Math.min(maxCy, mid + 15);
    }
    const cy = Math.max(minCy, lo + Math.random() * (hi - lo) - VIRTUAL_H * 0.1);
    return {
      x,
      cy,
      mm,
      rx,
      ry,
      eyeH,
      headHalf,
      shaftHalf,
      eyeTop: cy - ry,
      eyeBot: cy + ry,
      top: cy - ry - topCap,
      neck: cy + ry + ry * 0.2,
      passed: false,
    };
  }

  function showHint(text) {
    hintEl.textContent = text;
    hintEl.hidden = false;
  }

  function showGameOver() {
    gameOverEl.classList.remove("show");
    void gameOverEl.offsetWidth;
    gameOverEl.classList.add("show");
  }

  function hideGameOver() {
    gameOverEl.classList.remove("show");
  }

  function reset(holdingAlready) {
    state = holdingAlready ? "playing" : "ready";
    score = 0;
    vy = 0;
    shake = 0;
    accum = 0;
    particles = [];
    needles = [];
    needleIndex = 0;
    canRestart = false;
    if (state === "ready") showHint("tap to start");
    else hintEl.hidden = true;
    hideGameOver();
    pauseBtn.textContent = "停止";
    head = { x: 0, y: 430 };
    lastCy = head.y;
    points = [];
    const camX = head.x - vW * HEAD_RATIO;
    for (let x = camX - 20; x <= head.x; x += 5) {
      points.push({ x, y: head.y });
    }
    spawnX = head.x + vW * 0.4;
    ensureNeedles();
    updateHud();
    if (!holdingAlready) pointers.clear();
  }

  function ensureNeedles() {
    const horizon = head.x + vW * 1.45;
    while (spawnX < horizon) {
      const seconds = needles.length
        ? gapSeconds(Math.max(0, needleIndex - 1))
        : Math.max(0.4, (spawnX - head.x) / scrollSpeed(score));
      const n = makeNeedle(spawnX, needleIndex, lastCy, NEEDLE_REACH * seconds * 0.78);
      needles.push(n);
      lastCy = n.cy;
      spawnX += gapDistance(needleIndex);
      needleIndex += 1;
    }
  }

  function updateHud() {
    countEl.textContent = String(score);
    const upcoming = needles.find((n) => !n.passed);
    mmEl.textContent = String(upcoming ? upcoming.mm : eyeMm(needleIndex));
  }

  function overlapsSolid(x, y, n) {
    if (y >= n.eyeTop && y <= n.eyeBot) return false;
    const dx = Math.abs(x - n.x);
    if (y >= n.top && y <= n.neck) return dx <= n.headHalf;
    if (y > n.neck) return dx <= n.shaftHalf;
    return false;
  }

  function burst(x, y) {
    const py = Math.max(12, Math.min(VIRTUAL_H - 12, y));
    for (let i = 0; i < 26; i++) {
      const a = (Math.PI * 2 * i) / 26 + Math.random() * 0.35;
      const sp = 70 + Math.random() * 460;
      particles.push({
        x,
        y: py,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.65 + Math.random() * 0.45,
        age: 0,
        width: 1 + Math.random() * 1.4,
      });
    }
    shake = 7;
  }

  function die(x, y) {
    if (state !== "playing") return;
    head.x = x;
    head.y = y;
    points.push({ x, y });
    state = "dead";
    canRestart = pointers.size === 0;
    showHint("tap");
    showGameOver();
    burst(x, y);
    if (navigator.vibrate) navigator.vibrate(28);
  }

  function crossY(x0, y0, x1, y1, x) {
    const t = (x - x0) / (x1 - x0 || 1);
    return y0 + (y1 - y0) * t;
  }

  function step(dt) {
    const prevX = head.x;
    const prevY = head.y;
    const rising = pointers.size > 0;
    const target = rising ? -MAX_VY_UP : MAX_VY;
    const response = rising ? RESPONSE_UP : RESPONSE;
    vy += (target - vy) * (1 - Math.exp(-response * dt));
    const vx = scrollSpeed(score);
    head.x += vx * dt;
    head.y += vy * dt;

    if (head.y < 0 || head.y > VIRTUAL_H) {
      const edge = head.y < 0 ? 0 : VIRTUAL_H;
      const denom = head.y - prevY || 1;
      const t = (edge - prevY) / denom;
      const x = prevX + (head.x - prevX) * Math.min(1, Math.max(0, t));
      die(x, edge);
      return;
    }

    for (let i = 0; i < needles.length; i++) {
      const n = needles[i];
      if (n.passed) continue;
      if (head.x < n.x - n.headHalf - 2) break;

      const safeTop = n.eyeTop + THREAD_R;
      const safeBot = n.eyeBot - THREAD_R;
      const inSafe = (y) => y >= safeTop && y <= safeBot;
      const mouth = n.x - n.rx;
      const exit = n.x + n.rx;

      if (overlapsSolid(head.x, head.y, n)) {
        die(head.x, head.y);
        return;
      }

      if (!n.entered && prevX < mouth && head.x >= mouth) {
        const yAt = crossY(prevX, prevY, head.x, head.y, mouth);
        if (!inSafe(yAt)) {
          die(mouth, yAt);
          return;
        }
        n.entered = true;
      }

      if (n.entered && !n.passed) {
        if (head.x <= exit && !inSafe(head.y)) {
          die(head.x, head.y);
          return;
        }
        if (prevX < exit && head.x >= exit) {
          const yAt = crossY(prevX, prevY, head.x, head.y, exit);
          if (!inSafe(yAt)) {
            die(exit, yAt);
            return;
          }
          n.passed = true;
          score += 1;
          updateHud();
          if (navigator.vibrate) navigator.vibrate(8);
        }
      }
    }

    points.push({ x: head.x, y: head.y });
    ensureNeedles();

    const camX = head.x - vW * HEAD_RATIO;
    while (points.length > 2 && points[0].x < camX - 40) points.shift();
    while (needles.length && needles[0].passed && needles[0].x < camX - 80) {
      needles.shift();
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.12, dt);
      p.vy *= Math.pow(0.12, dt);
      if (p.age >= p.life) particles.splice(i, 1);
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 28);
  }

  function traceThread(camX) {
    let started = false;
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const x = points[i].x - camX;
      const y = points[i].y;
      if (x < -30) continue;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
        continue;
      }
      const prev = points[i - 1];
      const mx = (prev.x - camX + x) / 2;
      const my = (prev.y + y) / 2;
      ctx.quadraticCurveTo(prev.x - camX, prev.y, mx, my);
    }
    if (started && points.length) {
      const last = points[points.length - 1];
      ctx.lineTo(last.x - camX, last.y);
    }
    return started;
  }

  function drawNeedle(n, camX) {
    const cx = n.x - camX;
    if (cx < -80 || cx > vW + 80) return;
    const { cy, rx, ry, headHalf, shaftHalf, top, neck } = n;
    const bottom = VIRTUAL_H + 60;
    const grad = metalGradient(cx - headHalf, cx + headHalf);
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(cx - shaftHalf, neck - 2);
    ctx.lineTo(cx - shaftHalf * 0.58, bottom);
    ctx.lineTo(cx + shaftHalf * 0.58, bottom);
    ctx.lineTo(cx + shaftHalf, neck - 2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.bezierCurveTo(
      cx - headHalf * 0.42, top + ry * 0.08,
      cx - headHalf, cy - ry * 0.9,
      cx - headHalf, cy
    );
    ctx.bezierCurveTo(
      cx - headHalf, cy + ry * 0.78,
      cx - shaftHalf, neck - ry * 0.18,
      cx - shaftHalf, neck
    );
    ctx.lineTo(cx + shaftHalf, neck);
    ctx.bezierCurveTo(
      cx + shaftHalf, neck - ry * 0.18,
      cx + headHalf, cy + ry * 0.78,
      cx + headHalf, cy
    );
    ctx.bezierCurveTo(
      cx + headHalf, cy - ry * 0.9,
      cx + headHalf * 0.42, top + ry * 0.08,
      cx, top
    );
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx - headHalf * 0.22, top + ry * 0.35);
    ctx.bezierCurveTo(
      cx - headHalf * 0.34, cy,
      cx - shaftHalf * 0.42, neck,
      cx - shaftHalf * 0.2, bottom
    );
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = Math.max(0.7, headHalf * 0.11);
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx + rx * 0.28, cy, Math.max(0.6, rx * 0.18), ry * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry * 0.94, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  function drawMountains(camX) {
    if (!mountains.complete || !mountains.naturalWidth) return;
    // The first column does not continue the right edge. Dropping it lets the strip loop cleanly.
    const srcX = 1;
    const srcW = mountains.naturalWidth - srcX;
    const srcH = mountains.naturalHeight;
    const scale = srcH / VIRTUAL_H;
    const px = dpr * (cssH / VIRTUAL_H);
    const scroll = Math.round(camX * MOUNTAIN_PARALLAX * px) / px;
    let srcOffset = (scroll * scale) % srcW;
    if (srcOffset < 0) srcOffset += srcW;

    ctx.save();
    ctx.globalAlpha = MOUNTAIN_ALPHA;
    let destX = 0;
    let sx = srcOffset;
    while (destX < vW) {
      const srcTake = Math.min(srcW - sx, (vW - destX) * scale);
      const destTake = srcTake / scale;
      if (srcTake <= 0 || destTake <= 0) break;
      ctx.drawImage(
        mountains,
        srcX + sx,
        0,
        srcTake,
        srcH,
        destX,
        0,
        destTake,
        VIRTUAL_H
      );
      destX += destTake;
      sx = 0;
    }
    ctx.restore();
  }

  function draw() {
    const camX = head.x - vW * HEAD_RATIO;
    ctx.setTransform(dpr * (cssH / VIRTUAL_H), 0, 0, dpr * (cssH / VIRTUAL_H), 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, vW + 2, VIRTUAL_H + 2);

    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    drawMountains(camX);

    for (let i = 0; i < needles.length; i++) drawNeedle(needles[i], camX);

    if (traceThread(camX)) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = THREAD_WIDTH + 2.4;
      ctx.stroke();
      traceThread(camX);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = THREAD_WIDTH;
      ctx.stroke();
    }

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = 1 - p.age / p.life;
      const sx = p.x - camX;
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.moveTo(sx, p.y);
      const len = 8 + (1 - a) * 10;
      const mag = Math.hypot(p.vx, p.vy) || 1;
      ctx.lineTo(sx - (p.vx / mag) * len, p.y - (p.vy / mag) * len);
      ctx.stroke();
    }

    ctx.restore();
  }

  function frameStep(now) {
    if (!lastTime) lastTime = now;
    let dt = (now - lastTime) / 1000;
    lastTime = now;
    if (dt > 0.05) dt = 0.05;

    if (state === "playing") {
      accum += dt;
      let guard = 0;
      while (accum >= STEP && state === "playing" && guard < 40) {
        accum -= STEP;
        step(STEP);
        guard += 1;
      }
    }
    updateParticles(dt);
    draw();
    requestAnimationFrame(frameStep);
  }

  function restartIfArmed() {
    if (state === "dead" && canRestart) {
      const stillHolding = pointers.size > 0;
      reset(stillHolding);
    }
  }

  frame.addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("#pause")) return;
    e.preventDefault();
    try {
      frame.setPointerCapture(e.pointerId);
    } catch (err) {
      /* The pointer can already be gone by the time this runs. */
    }
    pointers.add(e.pointerId);
    if (state === "ready") {
      state = "playing";
      hintEl.hidden = true;
      lastTime = performance.now();
      accum = 0;
      return;
    }
    restartIfArmed();
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (state === "dead" && pointers.size === 0) canRestart = true;
  }

  frame.addEventListener("pointerup", endPointer);
  frame.addEventListener("pointercancel", endPointer);

  pauseBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (state === "playing") {
      state = "paused";
      pauseBtn.textContent = "再開";
      pointers.clear();
    } else if (state === "paused") {
      state = "playing";
      pauseBtn.textContent = "停止";
      lastTime = performance.now();
      accum = 0;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") {
      state = "paused";
      pauseBtn.textContent = "再開";
      pointers.clear();
    }
  });

  // iOS starts a text selection on touchstart. user-select: none does not stop the highlight.
  function suppressTextTouch(e) {
    e.preventDefault();
    const sel = document.getSelection();
    if (sel && sel.rangeCount) sel.removeAllRanges();
  }

  document.addEventListener("touchstart", suppressTextTouch, { capture: true, passive: false });
  document.addEventListener("touchend", suppressTextTouch, { capture: true, passive: false });
  document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("selectstart", (e) => e.preventDefault());
  document.addEventListener("dragstart", (e) => e.preventDefault());
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (sel && sel.rangeCount) sel.removeAllRanges();
  });

  window.addEventListener("resize", layout);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", layout);
  }

  layout();
  reset(false);
  requestAnimationFrame(frameStep);
})();
