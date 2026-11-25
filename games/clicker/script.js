// Pointless Clicker: click the button. It runs, shrinks, lies and has fake friends.

const arena = document.getElementById("arena");
const stage = document.getElementById("stage");
const pauseBtn = document.getElementById("pauseBtn");
const startOverlay = document.getElementById("startOverlay");
const pauseOverlay = document.getElementById("pauseOverlay");
const endOverlay = document.getElementById("endOverlay");

// ---------- Settings ----------
const GAME_LENGTH = 30;          // seconds per round
const COMBO_WINDOW = 1200;       // ms between hits to keep a combo going
const MAX_COMBO = 5;

// Difficulty levels
//   startSize / minSize: button size in px (before scaling for small screens)
//   shrink:      size multiplier after every hit
//   drift:       how fast the button wanders on its own
//   flee:        mouse only — how far away it notices you, and how hard it runs
//   decoys:      number of fake buttons
//   nopeChance:  chance a perfectly good click just doesn't count
//   dontEvery:   [min, max] ms between "DON'T" moments; dontFor: how long they last
const LEVELS = {
  easy:   { startSize: 120, minSize: 70, shrink: 0.95, drift: 0.5, flee: null,                   decoys: 1, nopeChance: 0.08, dontEvery: [7000, 10000], dontFor: 1400 },
  medium: { startSize: 110, minSize: 54, shrink: 0.93, drift: 1.1, flee: { radius: 80, push: 7 }, decoys: 2, nopeChance: 0.12, dontEvery: [5000, 8000],  dontFor: 1500 },
  hard:   { startSize: 100, minSize: 40, shrink: 0.91, drift: 1.8, flee: { radius: 120, push: 11 }, decoys: 4, nopeChance: 0.15, dontEvery: [3500, 6000], dontFor: 1700 }
};
const PENALTY_FAKE = 2;
const PENALTY_DONT = 3;

const TARGET_LABELS = ["CLICK", "ME!", "HERE", "TAP", "PRESS", "YES", "OK"];
const DECOY_LABELS = ["CL1CK", "CLlCK", "ME?", "HERF", "TAP?", "NO", "OK?", "YES!"];

// ---------- State ----------
let difficulty = "medium";
let level = LEVELS[difficulty];
let target = null;               // { el, x, y, size, vx, vy, danger }
let decoys = [];
let score = 0;
let clicks = 0;                  // hits that counted
let nopes = 0;                   // hits that didn't count (for no reason)
let fooled = 0;                  // fakes and DON'T clicks
let combo = 1;
let lastHitAt = 0;
let timeLeft = GAME_LENGTH;
let best = loadBest();
let gameActive = false;
let paused = false;
let elapsed = 0;                 // ms of actual play this round
let secondClock = 0;
let decoyClock = 0;
let nextDangerIn = 0;
let dangerLeft = 0;
let endedAt = 0;
let mouse = null;                // last mouse position inside the arena

// ---------- Helpers ----------

function loadBest() {
  return Number(localStorage.getItem(`clickerBest_${difficulty}`)) || 0;
}

function rand(min, max) { return min + Math.random() * (max - min); }
function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

// Buttons shrink a bit on small screens so the arena doesn't feel cramped
function sizeScale() {
  return Math.min(1, Math.max(0.65, arena.clientWidth / 640));
}

function arenaSize() {
  return { w: arena.clientWidth, h: arena.clientHeight };
}

function place(obj) {
  obj.el.style.width = `${obj.size}px`;
  obj.el.style.height = `${obj.size}px`;
  obj.el.style.fontSize = `${Math.max(obj.size / 9, 7)}px`;
  obj.el.style.transform = `translate(${obj.x}px, ${obj.y}px)`;
}

function clampInside(obj) {
  const { w, h } = arenaSize();
  obj.x = Math.max(0, Math.min(w - obj.size, obj.x));
  obj.y = Math.max(0, Math.min(h - obj.size, obj.y));
}

function randomSpot(size, avoid) {
  const { w, h } = arenaSize();
  for (let tries = 0; tries < 20; tries++) {
    const x = rand(0, Math.max(w - size, 0));
    const y = rand(0, Math.max(h - size, 0));
    if (!avoid || Math.hypot(x - avoid.x, y - avoid.y) > size + avoid.size * 0.6) return { x, y };
  }
  return { x: rand(0, Math.max(w - size, 0)), y: rand(0, Math.max(h - size, 0)) };
}

function floatText(x, y, text, kind) {
  const el = document.createElement("div");
  el.className = `float-text ${kind}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  arena.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

function ripple(x, y) {
  const el = document.createElement("div");
  el.className = "ripple";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  arena.appendChild(el);
  setTimeout(() => el.remove(), 500);
}

function localPoint(e) {
  const r = arena.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

// ---------- Building the buttons ----------

function makeTarget() {
  const el = document.createElement("button");
  el.className = "target";
  el.tabIndex = -1;
  el.innerHTML = "<span>CLICK</span>";
  arena.appendChild(el);
  const size = level.startSize * sizeScale();
  const spot = randomSpot(size);
  const angle = rand(0, Math.PI * 2);
  target = { el, x: spot.x, y: spot.y, size, vx: Math.cos(angle), vy: Math.sin(angle), danger: false };
  place(target);
  el.addEventListener("pointerdown", onTargetHit);
}

function makeDecoys() {
  decoys.forEach((d) => d.el.remove());
  decoys = [];
  for (let i = 0; i < level.decoys; i++) {
    const el = document.createElement("button");
    el.className = "decoy";
    el.tabIndex = -1;
    el.innerHTML = `<span>${pick(DECOY_LABELS)}</span>`;
    arena.appendChild(el);
    const size = level.startSize * sizeScale() * rand(0.6, 0.85);
    const spot = randomSpot(size, target);
    const d = { el, x: spot.x, y: spot.y, size };
    place(d);
    el.addEventListener("pointerdown", (e) => onDecoyHit(e, d));
    decoys.push(d);
  }
}

function shuffleDecoys() {
  decoys.forEach((d) => {
    const spot = randomSpot(d.size, target);
    d.x = spot.x;
    d.y = spot.y;
    d.el.querySelector("span").textContent = pick(DECOY_LABELS);
    place(d);
  });
}

function setDanger(on) {
  target.danger = on;
  target.el.classList.toggle("danger", on);
  target.el.querySelector("span").textContent = on ? "DON'T" : pick(TARGET_LABELS);
}

// ---------- Clicking ----------

function onTargetHit(e) {
  e.preventDefault();
  e.stopPropagation();
  if (!gameActive || paused) return;
  const p = localPoint(e);
  ripple(p.x, p.y);

  if (target.danger) {
    score = Math.max(0, score - PENALTY_DONT);
    fooled++;
    combo = 1;
    floatText(p.x, p.y, `TOLD YOU -${PENALTY_DONT}`, "bad");
    shake(stage);
    if (navigator.vibrate) navigator.vibrate(60);
    updateHUD();
    return;
  }

  // Sometimes a click just doesn't count. That's the point.
  if (Math.random() < level.nopeChance) {
    nopes++;
    floatText(p.x, p.y, pick(["NOPE", "NAH", "MISSED? NO.", "DIDN'T COUNT"]), "meh");
    teleportTarget();
    return;
  }

  const now = performance.now();
  combo = now - lastHitAt < COMBO_WINDOW ? Math.min(combo + 1, MAX_COMBO) : 1;
  lastHitAt = now;
  score += combo;
  clicks++;
  floatText(p.x, p.y, combo > 1 ? `+${combo} COMBO` : "+1", "good");

  // Shrink, relabel, run somewhere else
  target.size = Math.max(level.minSize * sizeScale(), target.size * level.shrink);
  target.el.querySelector("span").textContent = pick(TARGET_LABELS);
  target.el.classList.remove("pop");
  void target.el.offsetWidth;
  target.el.classList.add("pop");
  teleportTarget();
  shuffleDecoys();
  updateHUD();
}

function onDecoyHit(e, d) {
  e.preventDefault();
  e.stopPropagation();
  if (!gameActive || paused) return;
  const p = localPoint(e);
  ripple(p.x, p.y);
  score = Math.max(0, score - PENALTY_FAKE);
  fooled++;
  combo = 1;
  floatText(p.x, p.y, `FAKE! -${PENALTY_FAKE}`, "bad");
  const spot = randomSpot(d.size, target);
  d.x = spot.x;
  d.y = spot.y;
  place(d);
  updateHUD();
}

// Clicking empty space: no penalty, but the combo breaks
arena.addEventListener("pointerdown", (e) => {
  if (!gameActive || paused || e.target.closest(".overlay")) return;
  const p = localPoint(e);
  ripple(p.x, p.y);
  if (combo > 1) floatText(p.x, p.y, "COMBO LOST", "meh");
  combo = 1;
  updateHUD();
});

function teleportTarget() {
  const spot = randomSpot(target.size, mouse ? { x: mouse.x - target.size / 2, y: mouse.y - target.size / 2, size: target.size } : null);
  target.x = spot.x;
  target.y = spot.y;
  const angle = rand(0, Math.PI * 2);
  target.vx = Math.cos(angle);
  target.vy = Math.sin(angle);
  place(target);
}

// Mouse only: the button runs away from your cursor (and chases it when it says DON'T)
arena.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  mouse = localPoint(e);
});
arena.addEventListener("pointerleave", () => { mouse = null; });

function fleeFromMouse(k) {
  if (!mouse || !level.flee) return;
  const cx = target.x + target.size / 2;
  const cy = target.y + target.size / 2;
  const dx = cx - mouse.x;
  const dy = cy - mouse.y;
  const dist = Math.hypot(dx, dy) || 1;
  const reach = level.flee.radius + target.size / 2;
  if (dist > reach) return;

  const dir = target.danger ? -0.6 : 1;       // DON'T mode: it comes to you instead
  const strength = level.flee.push * (1 - dist / reach) * k * dir;
  const beforeX = target.x;
  const beforeY = target.y;
  target.x += (dx / dist) * strength * 2;
  target.y += (dy / dist) * strength * 2;
  clampInside(target);

  // Cornered? Panic-teleport somewhere else
  if (!target.danger && Math.abs(target.x - beforeX) < 0.5 && Math.abs(target.y - beforeY) < 0.5 && dist < target.size * 0.7) {
    teleportTarget();
  }
}

// ---------- Game flow ----------

function startGame() {
  arena.querySelectorAll(".target, .decoy, .float-text, .ripple").forEach((el) => el.remove());
  score = 0;
  clicks = 0;
  nopes = 0;
  fooled = 0;
  combo = 1;
  lastHitAt = 0;
  timeLeft = GAME_LENGTH;
  elapsed = 0;
  secondClock = 0;
  decoyClock = 0;
  dangerLeft = 0;
  nextDangerIn = rand(...level.dontEvery);
  makeTarget();
  makeDecoys();
  gameActive = true;
  setPaused(false);
  startOverlay.classList.remove("show");
  endOverlay.classList.remove("show");
  updateHUD();
}

function endGame() {
  if (!gameActive) return;
  gameActive = false;
  endedAt = performance.now();
  setPaused(false);
  if (target) setDanger(false);

  const newBest = score > best;
  if (newBest) {
    best = score;
    localStorage.setItem(`clickerBest_${difficulty}`, String(best));
  }
  updateHUD();

  document.getElementById("endScore").textContent = score;
  document.getElementById("endClicks").textContent = clicks;
  document.getElementById("endNopes").textContent = nopes;
  document.getElementById("endFooled").textContent = fooled;
  document.getElementById("newBest").classList.toggle("show", newBest);
  document.getElementById("endNote").textContent =
    nopes > 0 ? `${nopes} of your clicks didn't count. No reason. Pointless, right?` : `Best on ${difficulty}: ${best}`;
  endOverlay.classList.add("show");
}

function canRestart() {
  return performance.now() - endedAt > 900;
}

function togglePause() {
  if (!gameActive) return;
  setPaused(!paused);
}

function setPaused(value) {
  paused = value;
  pauseBtn.querySelector("span").textContent = paused ? "Resume" : "Pause";
  pauseBtn.querySelector("i").className = paused ? "fas fa-play" : "fas fa-pause";
  pauseBtn.classList.toggle("is-active", paused);
  pauseOverlay.classList.toggle("show", paused);
}

function setDifficulty(name) {
  difficulty = name;
  level = LEVELS[name];
  document.querySelectorAll(".seg button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === name);
  });
  best = loadBest();
  if (gameActive) startGame();
  else updateHUD();
}

function updateHUD() {
  setStat("timer", timeLeft);
  document.getElementById("timeBar").style.width = `${(timeLeft / GAME_LENGTH) * 100}%`;
  document.getElementById("timeStat").classList.toggle("danger", gameActive && timeLeft <= 5);
  setStat("score", score);
  setStat("combo", `x${combo}`);
  setStat("best", best);
}

// ---------- Main loop ----------

let lastFrame = performance.now();
function loop(now) {
  const dtMs = Math.min(now - lastFrame, 50);
  lastFrame = now;
  const k = dtMs / (1000 / 60);

  if (gameActive && !paused && target) {
    elapsed += dtMs;

    // Wander around, bouncing off the walls
    const { w, h } = arenaSize();
    target.x += target.vx * level.drift * k;
    target.y += target.vy * level.drift * k;
    if (target.x <= 0 || target.x >= w - target.size) target.vx *= -1;
    if (target.y <= 0 || target.y >= h - target.size) target.vy *= -1;
    clampInside(target);
    fleeFromMouse(k);
    place(target);

    // "DON'T" moments
    if (dangerLeft > 0) {
      dangerLeft -= dtMs;
      if (dangerLeft <= 0) {
        setDanger(false);
        nextDangerIn = rand(...level.dontEvery);
      }
    } else {
      nextDangerIn -= dtMs;
      if (nextDangerIn <= 0) {
        setDanger(true);
        dangerLeft = level.dontFor;
      }
    }

    // Fakes reshuffle every few seconds
    decoyClock += dtMs;
    if (decoyClock >= 2500) {
      decoyClock = 0;
      shuffleDecoys();
    }

    // Countdown
    secondClock += dtMs;
    if (secondClock >= 1000) {
      secondClock -= 1000;
      timeLeft--;
      updateHUD();
      if (timeLeft <= 0) endGame();
    }

    // Combo fades if you're too slow
    if (combo > 1 && now - lastHitAt > COMBO_WINDOW) {
      combo = 1;
      updateHUD();
    }
  }

  requestAnimationFrame(loop);
}

// ---------- Controls ----------

document.addEventListener("keydown", (e) => {
  if (e.code === "Space") e.preventDefault();
  if (e.key === "p" || e.key === "P" || e.key === "Escape") {
    togglePause();
    return;
  }
  if (!gameActive && !e.repeat && (e.code === "Space" || e.key === "Enter") && canRestart()) {
    startGame();
  }
});

document.getElementById("startBtn").addEventListener("click", startGame);
document.getElementById("againBtn").addEventListener("click", () => { if (canRestart()) startGame(); });
document.getElementById("resumeBtn").addEventListener("click", () => setPaused(false));
pauseBtn.addEventListener("click", () => { togglePause(); pauseBtn.blur(); });
document.querySelectorAll(".seg button").forEach((btn) => {
  btn.addEventListener("click", () => { setDifficulty(btn.dataset.level); btn.blur(); });
});

// Keep buttons inside the arena if the window is resized or the phone rotates
window.addEventListener("resize", () => {
  if (!target) return;
  clampInside(target);
  place(target);
  decoys.forEach((d) => { clampInside(d); place(d); });
});

// Pause automatically if the player switches tab or app
document.addEventListener("visibilitychange", () => {
  if (document.hidden && gameActive) setPaused(true);
});

// ---------- Start ----------
updateHUD();
requestAnimationFrame(loop);
