const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const pauseBtn = document.getElementById("pauseBtn");
const startOverlay = document.getElementById("startOverlay");
const pauseOverlay = document.getElementById("pauseOverlay");
const endOverlay = document.getElementById("endOverlay");

// ---------- Settings ----------
const GAME_LENGTH = 30;          // seconds to survive
const DANGER_LINE_Y = 410;       // blocks must not cross this line
const SURVIVAL_BONUS = 100;      // extra points for lasting the full time
const BULLET_SPEED = 5;
const AUTO_FIRE_MS = 220;        // holding FIRE on a touch screen shoots this often

// Difficulty levels
//   lives:      blocks allowed past the line before game over
//   spawnEvery: milliseconds between new blocks
//   fallSpeed:  pixels a block falls per frame
//   points:     points for each block hit
const LEVELS = {
  easy:   { lives: 8, spawnEvery: 2200, fallSpeed: 1.2, points: 5 },
  medium: { lives: 5, spawnEvery: 1500, fallSpeed: 2,   points: 10 },
  hard:   { lives: 3, spawnEvery: 1000, fallSpeed: 2.8, points: 20 }
};
let difficulty = "medium";
let level = LEVELS[difficulty];

// ---------- State ----------
let player = { x: 385, y: 450, width: 30, height: 30, speed: 5 };
let bullets = [];
let enemies = [];
let particles = [];
let popups = [];                 // floating "+10" texts
let gameTime = GAME_LENGTH;
let survivedTime = 0;
let lives = level.lives;
let score = 0;
let hits = 0;
let best = loadBest();
let gameActive = false;          // false until START is pressed
let paused = false;
let flashTimer = 0;              // red flash when a block crosses the line
let spawnClock = 0;              // ms since last block
let secondClock = 0;             // ms since last timer tick
const keysDown = {};

// Background stars for the playfield
const stars = Array.from({ length: 70 }, () => ({
  x: Math.random() * canvas.width,
  y: Math.random() * canvas.height,
  s: Math.random() * 1.8 + 0.4,
  v: Math.random() * 0.6 + 0.2
}));

// ---------- Input ----------

document.addEventListener("keydown", (e) => {
  if (e.key.startsWith("Arrow") || e.code === "Space") e.preventDefault(); // stop page scrolling
  // While the How to play screen is open, P / Esc / Space / Enter just close it
  if (help.isOpen()) {
    if (["p", "P", "Escape", "Enter"].includes(e.key) || e.code === "Space") {
      help.close();
      if (e.code === "Space") keysDown.skipNextShot = true;   // don't fire on that key's release
    }
    return;
  }
  if (e.key === "p" || e.key === "P" || e.key === "Escape") {
    togglePause();
    return;
  }
  // Space / Enter start a round from the start or results screen
  if (!gameActive && !e.repeat && (e.code === "Space" || e.key === "Enter")) {
    if (!canRestart()) return;
    startGame();
    keysDown.skipNextShot = true;
    return;
  }
  keysDown[e.key] = true;
});

document.addEventListener("keyup", (e) => {
  keysDown[e.key] = false;
  if (e.code === "Space") {
    e.preventDefault();
    if (keysDown.skipNextShot) { keysDown.skipNextShot = false; return; }
    shootBullet();
  }
});

// Clear held keys if the window loses focus, so the player doesn't keep sliding
window.addEventListener("blur", releaseAll);

// After a round ends, ignore Space/FIRE for a moment so a player who was
// mashing the button gets to see their results
let endedAt = 0;
function canRestart() {
  return performance.now() - endedAt > 900;
}

function releaseAll() {
  for (const k in keysDown) keysDown[k] = false;
}

// Touch / on-screen buttons
holdButton(document.getElementById("leftBtn"), () => { keysDown.ArrowLeft = true; }, () => { keysDown.ArrowLeft = false; });
holdButton(document.getElementById("rightBtn"), () => { keysDown.ArrowRight = true; }, () => { keysDown.ArrowRight = false; });

let autoFire;
holdButton(document.getElementById("fireBtn"),
  () => {
    if (help.isOpen()) return;
    if (!gameActive) { if (canRestart()) startGame(); return; }
    shootBullet();
    clearInterval(autoFire);
    autoFire = setInterval(shootBullet, AUTO_FIRE_MS);
  },
  () => clearInterval(autoFire)
);

document.getElementById("startBtn").addEventListener("click", startGame);
document.getElementById("againBtn").addEventListener("click", startGame);
document.getElementById("resumeBtn").addEventListener("click", () => setPaused(false));
pauseBtn.addEventListener("click", () => { togglePause(); pauseBtn.blur(); });
document.querySelectorAll(".seg button").forEach((btn) => {
  btn.addEventListener("click", () => { setDifficulty(btn.dataset.level); btn.blur(); });
});

// Pause automatically if the player switches tab or app
document.addEventListener("visibilitychange", () => {
  if (document.hidden && gameActive) setPaused(true);
});

function shootBullet() {
  if (!gameActive || paused) return;
  const randomAngle = Math.random() * Math.PI * 2;
  bullets.push({
    x: player.x + player.width / 2,
    y: player.y,
    px: player.x + player.width / 2,
    py: player.y,
    dx: Math.cos(randomAngle) * BULLET_SPEED,
    dy: Math.sin(randomAngle) * BULLET_SPEED,
    width: 6,
    height: 6
  });
}

// ---------- Pause ----------

function togglePause() {
  if (help.isOpen()) { help.close(); return; }
  if (!gameActive) return;
  setPaused(!paused);
}

function setPaused(value) {
  paused = value;
  pauseBtn.querySelector("span").textContent = paused ? "Resume" : "Pause";
  pauseBtn.querySelector("i").className = paused ? "fas fa-play" : "fas fa-pause";
  pauseBtn.classList.toggle("is-active", paused);
  pauseOverlay.classList.toggle("show", paused);
  releaseAll();
  clearInterval(autoFire);
}

// ---------- Difficulty ----------

// Best score is kept separately for each level
function loadBest() {
  return Number(localStorage.getItem(`shooterBest_${difficulty}`)) || 0;
}

function setDifficulty(name) {
  difficulty = name;
  level = LEVELS[name];
  document.querySelectorAll(".seg button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === name);
  });
  best = loadBest();
  if (gameActive) startGame();   // changing level mid-round starts a fresh round
  else { lives = level.lives; updateHUD(); }
}

// ---------- Game logic ----------

function spawnEnemy() {
  const x = Math.random() * (canvas.width - 30);
  enemies.push({
    x, y: -30, width: 30, height: 30,
    speed: level.fallSpeed,
    hue: Math.random() < 0.5 ? "pink" : "violet",
    spin: Math.random() * Math.PI
  });
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
         a.y < b.y + b.height && a.y + a.height > b.y;
}

function explode(x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 1 + Math.random() * 4;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 30 + Math.random() * 20, color });
  }
}

function checkCollisions() {
  // Bullet-enemy hits: each hit scores points
  for (let e = enemies.length - 1; e >= 0; e--) {
    for (let b = bullets.length - 1; b >= 0; b--) {
      if (overlaps(bullets[b], enemies[e])) {
        const en = enemies[e];
        explode(en.x + 15, en.y + 15, en.hue === "pink" ? "#ff3cac" : "#7b5cff");
        explode(en.x + 15, en.y + 15, "#ffd23f", 8);
        popups.push({ x: en.x + 15, y: en.y, text: `+${level.points}`, life: 45 });
        enemies.splice(e, 1);
        bullets.splice(b, 1);
        hits++;
        score += level.points;
        break;
      }
    }
  }

  // Blocks crossing the danger line cost a life
  for (let e = enemies.length - 1; e >= 0; e--) {
    if (enemies[e].y + enemies[e].height >= DANGER_LINE_Y) {
      explode(enemies[e].x + 15, DANGER_LINE_Y, "#ff4d6d", 24);
      enemies.splice(e, 1);
      lives--;
      flashTimer = 15;
      shake(stage);
      if (navigator.vibrate) navigator.vibrate(80);
      if (lives <= 0) {
        endGame(false);
        return;
      }
    }
  }

  // Player-enemy collision (blocks normally vanish at the line first)
  if (enemies.some((en) => overlaps(en, player))) endGame(false);
}

let lastFrame = performance.now();
function loop(now) {
  const dtMs = Math.min(now - lastFrame, 50);   // cap so a slow frame doesn't teleport things
  lastFrame = now;
  const k = dtMs / (1000 / 60);                 // 1.0 at 60 FPS

  // Stars always drift, even on menus
  stars.forEach((s) => {
    if (!paused) s.y += s.v * k;
    if (s.y > canvas.height) { s.y = 0; s.x = Math.random() * canvas.width; }
  });

  if (gameActive && !paused) {
    // Movement
    if (keysDown.ArrowLeft) player.x -= player.speed * k;
    if (keysDown.ArrowRight) player.x += player.speed * k;
    player.x = Math.max(0, Math.min(canvas.width - player.width, player.x));

    // Bullets
    bullets.forEach((b) => { b.px = b.x; b.py = b.y; b.x += b.dx * k; b.y += b.dy * k; });
    bullets = bullets.filter((b) =>
      b.x >= -10 && b.x <= canvas.width + 10 && b.y >= -10 && b.y <= canvas.height + 10);

    // Blocks
    enemies.forEach((en) => { en.y += en.speed * k; en.spin += 0.02 * k; });

    // Spawning
    spawnClock += dtMs;
    if (spawnClock >= level.spawnEvery) {
      spawnClock -= level.spawnEvery;
      spawnEnemy();
    }

    // Countdown
    secondClock += dtMs;
    if (secondClock >= 1000) {
      secondClock -= 1000;
      gameTime--;
      survivedTime++;
      if (gameTime <= 0) endGame(true);
    }

    checkCollisions();
    if (flashTimer > 0) flashTimer--;
    updateHUD();
  }

  if (!paused) {
    particles.forEach((p) => { p.x += p.vx * k; p.y += p.vy * k; p.vx *= 0.96; p.vy *= 0.96; p.life -= k; });
    particles = particles.filter((p) => p.life > 0);
    popups.forEach((p) => { p.y -= 0.8 * k; p.life -= k; });
    popups = popups.filter((p) => p.life > 0);
  }

  draw(now);
  requestAnimationFrame(loop);
}

function updateHUD() {
  setStat("timer", gameTime);
  document.getElementById("timeBar").style.width = `${(gameTime / GAME_LENGTH) * 100}%`;
  document.getElementById("timeStat").classList.toggle("danger", gameActive && gameTime <= 5);
  setStat("lives", "♥".repeat(Math.max(lives, 0)) || "-");
  setStat("score", score);
  setStat("best", best);
}

function startGame() {
  gameTime = GAME_LENGTH;
  survivedTime = 0;
  lives = level.lives;
  score = 0;
  hits = 0;
  enemies = [];
  bullets = [];
  particles = [];
  popups = [];
  player.x = 385;
  flashTimer = 0;
  spawnClock = level.spawnEvery - 400;   // first block appears almost right away
  secondClock = 0;
  gameActive = true;
  setPaused(false);
  startOverlay.classList.remove("show");
  endOverlay.classList.remove("show");
  updateHUD();
}

function endGame(win) {
  if (!gameActive) return; // only end once
  gameActive = false;
  endedAt = performance.now();
  setPaused(false);
  clearInterval(autoFire);

  if (win) score += SURVIVAL_BONUS;
  const newBest = score > best;
  if (newBest) {
    best = score;
    localStorage.setItem(`shooterBest_${difficulty}`, String(best));
  }
  updateHUD();

  const title = document.getElementById("endTitle");
  title.textContent = win ? "YOU SURVIVED!" : "GAME OVER";
  title.className = `overlay-title ${win ? "win" : "lose"}`;
  document.getElementById("endHits").textContent = hits;
  document.getElementById("endScore").textContent = score;
  document.getElementById("endTime").textContent = `${survivedTime}s`;
  document.getElementById("newBest").classList.toggle("show", newBest);
  document.getElementById("endNote").textContent = win
    ? `Includes +${SURVIVAL_BONUS} survival bonus`
    : `Best on ${difficulty}: ${best}`;
  endOverlay.classList.add("show");
}

// ---------- Drawing ----------

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function draw(now) {
  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, "#0a0726");
  bg.addColorStop(1, "#1a0b3a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#ffffff";
  stars.forEach((s) => {
    ctx.globalAlpha = 0.3 + s.v * 0.8;
    ctx.fillRect(s.x, s.y, s.s, s.s);
  });
  ctx.globalAlpha = 1;

  // Red flash when a block gets through
  if (flashTimer > 0) {
    ctx.fillStyle = `rgba(255, 77, 109, ${flashTimer / 40})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Danger zone + pulsing line
  const pulse = 0.55 + Math.sin(now / 250) * 0.25;
  const zone = ctx.createLinearGradient(0, DANGER_LINE_Y, 0, canvas.height);
  zone.addColorStop(0, "rgba(255, 77, 109, 0.14)");
  zone.addColorStop(1, "rgba(255, 77, 109, 0)");
  ctx.fillStyle = zone;
  ctx.fillRect(0, DANGER_LINE_Y, canvas.width, canvas.height - DANGER_LINE_Y);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 77, 109, ${pulse + 0.2})`;
  ctx.shadowColor = "#ff4d6d";
  ctx.shadowBlur = 12;
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -now / 40;
  ctx.beginPath();
  ctx.moveTo(0, DANGER_LINE_Y);
  ctx.lineTo(canvas.width, DANGER_LINE_Y);
  ctx.stroke();
  ctx.restore();

  // Blocks
  enemies.forEach((en) => {
    const main = en.hue === "pink" ? "#ff3cac" : "#7b5cff";
    const dark = en.hue === "pink" ? "#9e1068" : "#3a22a8";
    const g = ctx.createLinearGradient(en.x, en.y, en.x + en.width, en.y + en.height);
    g.addColorStop(0, main);
    g.addColorStop(1, dark);
    ctx.save();
    ctx.shadowColor = main;
    ctx.shadowBlur = 16;
    ctx.fillStyle = g;
    roundRect(en.x, en.y, en.width, en.height, 6);
    ctx.fill();
    ctx.restore();
    // angry little face
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(en.x + 8, en.y + 11, 4, 4);
    ctx.fillRect(en.x + 18, en.y + 11, 4, 4);
    ctx.fillRect(en.x + 9, en.y + 20, 12, 2);
  });

  // Bullets with a short glowing trail
  ctx.save();
  ctx.lineCap = "round";
  bullets.forEach((b) => {
    ctx.strokeStyle = "rgba(255, 210, 63, 0.5)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(b.x + 3 - b.dx * 2, b.y + 3 - b.dy * 2);
    ctx.lineTo(b.x + 3, b.y + 3);
    ctx.stroke();
    ctx.shadowColor = "#ffd23f";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#fff4c2";
    ctx.beginPath();
    ctx.arc(b.x + 3, b.y + 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  });
  ctx.restore();

  // Player ship
  const cx = player.x + player.width / 2;
  const top = player.y - 4;
  const flame = 6 + Math.sin(now / 40) * 3;
  ctx.save();
  ctx.fillStyle = "#ff9a3c";
  ctx.beginPath();
  ctx.moveTo(cx - 6, player.y + player.height - 2);
  ctx.lineTo(cx + 6, player.y + player.height - 2);
  ctx.lineTo(cx, player.y + player.height + flame);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = "#2de2e6";
  ctx.shadowBlur = 18;
  const sg = ctx.createLinearGradient(0, top, 0, player.y + player.height);
  sg.addColorStop(0, "#c9fdff");
  sg.addColorStop(1, "#2de2e6");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(cx, top);
  ctx.lineTo(player.x + player.width + 2, player.y + player.height);
  ctx.lineTo(cx, player.y + player.height - 7);
  ctx.lineTo(player.x - 2, player.y + player.height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Explosion particles
  particles.forEach((p) => {
    ctx.globalAlpha = Math.max(p.life / 50, 0);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 4, 4);
  });
  ctx.globalAlpha = 1;

  // Floating points
  ctx.font = '14px "Press Start 2P", monospace';
  ctx.textAlign = "center";
  popups.forEach((p) => {
    ctx.globalAlpha = Math.max(p.life / 45, 0);
    ctx.fillStyle = "#b8ff3c";
    ctx.fillText(p.text, p.x, p.y);
  });
  ctx.globalAlpha = 1;
}

// ---------- Start ----------

const help = setupHelp({
  isActive: () => gameActive,
  isPaused: () => paused,
  setPaused
});

updateHUD();
requestAnimationFrame(loop);
