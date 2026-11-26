const canvas = document.getElementById("mazeCanvas");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const toastEl = document.getElementById("toast");
const pauseBtn = document.getElementById("pauseBtn");
const revealBtn = document.getElementById("revealBtn");
const pauseOverlay = document.getElementById("pauseOverlay");

// ---------- Settings ----------
const rows = 10;
const cols = 10;
const cellSize = canvas.width / cols;
const ROUND_TIME = 30;
// The exit must be at least this many steps from the start (by walkable path),
// so it is never stuck right next to the player.
const MIN_EXIT_DISTANCE = 6;
const WALL_CHANCE = { easy: 0.15, medium: 0.25, hard: 0.35 };

const COLORS = {
  floor: "#120d33",
  floorLine: "rgba(150, 130, 255, 0.08)",
  wallTop: "#6a55ff",
  wallBottom: "#3a2a9e",
  visited: "rgba(184, 255, 60, 0.08)",
  player: "#b8ff3c",
  exit: "#ffd23f"
};

// ---------- State ----------
let player = { x: 0, y: 0 };
let drawPos = { x: 0, y: 0 };      // smoothly follows `player` for animation
let maze = [];
let exit = { x: 0, y: 0 };
let visited = new Set();
let wins = 0;
let streak = 0;
let bestStreak = Number(localStorage.getItem("mazeBestStreak")) || 0;
let timer = ROUND_TIME;
let countdown;
let gameOver = false;
let difficulty = "medium";
let showExit = false;
let paused = false;
let started = false;               // false until PRESS START
let particles = [];
let mazeLayer = document.createElement("canvas"); // pre-drawn walls (faster)

// ---------- Maze generation ----------

function createMaze() {
  const wallProbability = WALL_CHANCE[difficulty];

  // Keep generating random grids until one has an exit cell that the
  // player can actually walk to from the start.
  let candidates = [];
  while (candidates.length === 0) {
    maze = [];
    for (let y = 0; y < rows; y++) {
      maze[y] = [];
      for (let x = 0; x < cols; x++) {
        maze[y][x] = Math.random() < wallProbability ? 1 : 0;
      }
    }
    maze[0][0] = 0; // Ensure player start is open

    const dist = distancesFromStart();
    candidates = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (dist[y][x] >= MIN_EXIT_DISTANCE) candidates.push({ x, y });
      }
    }
  }

  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  exit.x = pick.x;
  exit.y = pick.y;
  renderMazeLayer();
}

// Breadth-first search from the start cell. Returns a grid of step counts;
// cells that cannot be reached are -1.
function distancesFromStart() {
  const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const queue = [{ x: 0, y: 0 }];
  dist[0][0] = 0;
  while (queue.length) {
    const { x, y } = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows &&
          maze[ny][nx] === 0 && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[y][x] + 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return dist;
}

// ---------- Drawing ----------

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Draw the floor and walls once per maze onto a hidden canvas
function renderMazeLayer() {
  mazeLayer.width = canvas.width;
  mazeLayer.height = canvas.height;
  const c = mazeLayer.getContext("2d");

  c.fillStyle = COLORS.floor;
  c.fillRect(0, 0, canvas.width, canvas.height);

  c.strokeStyle = COLORS.floorLine;
  c.lineWidth = 1;
  for (let i = 1; i < cols; i++) {
    c.beginPath(); c.moveTo(i * cellSize, 0); c.lineTo(i * cellSize, canvas.height); c.stroke();
    c.beginPath(); c.moveTo(0, i * cellSize); c.lineTo(canvas.width, i * cellSize); c.stroke();
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (maze[y][x] !== 1) continue;
      const px = x * cellSize + 4;
      const py = y * cellSize + 4;
      const s = cellSize - 8;
      const g = c.createLinearGradient(px, py, px, py + s);
      g.addColorStop(0, COLORS.wallTop);
      g.addColorStop(1, COLORS.wallBottom);
      c.shadowColor = "rgba(123, 92, 255, 0.7)";
      c.shadowBlur = 14;
      c.fillStyle = g;
      roundRect(c, px, py, s, s, 9);
      c.fill();
      c.shadowBlur = 0;
      // top highlight
      c.fillStyle = "rgba(255, 255, 255, 0.18)";
      roundRect(c, px + 6, py + 5, s - 12, 5, 3);
      c.fill();
    }
  }
}

function draw(time) {
  // Ease the drawn player toward its real cell for smooth movement
  drawPos.x += (player.x - drawPos.x) * 0.35;
  drawPos.y += (player.y - drawPos.y) * 0.35;

  ctx.drawImage(mazeLayer, 0, 0);

  // Cells already walked through
  ctx.fillStyle = COLORS.visited;
  visited.forEach((key) => {
    const [x, y] = key.split(",").map(Number);
    ctx.fillRect(x * cellSize + 2, y * cellSize + 2, cellSize - 4, cellSize - 4);
  });

  // Exit (pulsing) — only when revealed or in the last 5 seconds
  if (started && (showExit || timer <= 5 || gameOver)) {
    const cx = exit.x * cellSize + cellSize / 2;
    const cy = exit.y * cellSize + cellSize / 2;
    const pulse = 0.75 + Math.sin(time / 180) * 0.25;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellSize * 0.7 * pulse);
    g.addColorStop(0, "rgba(255, 230, 120, 1)");
    g.addColorStop(0.4, "rgba(255, 210, 63, 0.7)");
    g.addColorStop(1, "rgba(255, 210, 63, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - cellSize, cy - cellSize, cellSize * 2, cellSize * 2);
    ctx.font = `${cellSize * 0.45}px serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🏁", cx, cy + 2);
  }

  // Player
  const px = drawPos.x * cellSize + cellSize / 2;
  const py = drawPos.y * cellSize + cellSize / 2;
  const bob = Math.sin(time / 250) * 1.5;
  ctx.shadowColor = COLORS.player;
  ctx.shadowBlur = 22;
  ctx.fillStyle = COLORS.player;
  ctx.beginPath();
  ctx.arc(px, py + bob, cellSize / 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // eyes
  ctx.fillStyle = "#0b1a05";
  ctx.beginPath();
  ctx.arc(px - 6, py - 3 + bob, 3.2, 0, Math.PI * 2);
  ctx.arc(px + 6, py - 3 + bob, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Particles (win celebration)
  particles.forEach((p) => {
    p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.life -= 1;
    ctx.globalAlpha = Math.max(p.life / 60, 0);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  });
  ctx.globalAlpha = 1;
  particles = particles.filter((p) => p.life > 0);

  requestAnimationFrame(draw);
}

function burst(x, y) {
  const colors = ["#b8ff3c", "#ffd23f", "#2de2e6", "#ff3cac", "#ffffff"];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 2 + Math.random() * 6;
    particles.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 3,
      size: 4 + Math.random() * 5,
      life: 40 + Math.random() * 30,
      color: colors[i % colors.length]
    });
  }
}

// ---------- HUD and messages ----------

function updateHUD() {
  setStat("timer", timer);
  document.getElementById("timeBar").style.width = `${(timer / ROUND_TIME) * 100}%`;
  document.getElementById("timeStat").classList.toggle("danger", timer <= 5);
  setStat("wins", wins);
  setStat("streak", streak);
  setStat("bestStreak", bestStreak);
}

let toastTimeout;
function showToast(text, kind) {
  toastEl.textContent = text;
  toastEl.className = `toast show ${kind}`;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toastEl.className = "toast"; }, 1700);
}

// ---------- Game flow ----------

function updateTimer() {
  if (gameOver || paused) return;
  timer--;
  updateHUD();
  if (timer <= 0) {
    gameOver = true;
    streak = 0;
    updateHUD();
    shake(stage);
    showToast("⏳ TIME'S UP!", "lose");
    setTimeout(resetGame, 2000);
  }
}

function resetGame() {
  player = { x: 0, y: 0 };
  drawPos = { x: 0, y: 0 };
  visited = new Set(["0,0"]);
  createMaze();
  timer = ROUND_TIME;
  gameOver = false;
  showExit = false;
  revealBtn.disabled = false;
  setPaused(false);
  updateHUD();
  clearInterval(countdown);
  countdown = setInterval(updateTimer, 1000);
}

function startGame() {
  if (help.isOpen()) return;
  started = true;
  startOverlay.classList.remove("show");
  resetGame();
}

function setDifficulty(level) {
  difficulty = level;
  document.querySelectorAll(".seg button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === level);
  });
  if (started) resetGame();
  else createMaze();       // before the first round, just swap the maze
}

function revealExit() {
  if (paused || gameOver) return;
  showExit = true;
  revealBtn.disabled = true;
  setTimeout(() => {
    showExit = false;
    revealBtn.disabled = false;
  }, 2000);
}

function togglePause() {
  if (help.isOpen()) { help.close(); return; }
  if (gameOver) return;
  setPaused(!paused);
}

function setPaused(value) {
  paused = value;
  pauseBtn.querySelector("span").textContent = paused ? "Resume" : "Pause";
  pauseBtn.querySelector("i").className = paused ? "fas fa-play" : "fas fa-pause";
  pauseBtn.classList.toggle("is-active", paused);
  pauseOverlay.classList.toggle("show", paused);
}

function tryMove(dx, dy) {
  if (gameOver || paused) return;
  const nx = player.x + dx;
  const ny = player.y + dy;
  if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || maze[ny][nx] === 1) return;

  player.x = nx;
  player.y = ny;
  visited.add(`${nx},${ny}`);

  if (player.x === exit.x && player.y === exit.y) {
    gameOver = true;
    wins++;
    streak++;
    if (streak > bestStreak) {
      bestStreak = streak;
      localStorage.setItem("mazeBestStreak", String(bestStreak));
    }
    updateHUD();
    burst(exit.x * cellSize + cellSize / 2, exit.y * cellSize + cellSize / 2);
    showToast(`🎉 VICTORY! STREAK ${streak}`, "win");
    setTimeout(resetGame, 2000);
  }
}

// ---------- Controls ----------

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const KEY_DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

// Keyboard
document.addEventListener("keydown", (e) => {
  if (e.code === "Space") e.preventDefault();
  // While the How to play screen is open, P / Esc / Space / Enter just close it
  if (help.isOpen()) {
    if (["p", "P", "Escape", "Enter"].includes(e.key) || e.code === "Space") help.close();
    return;
  }
  if (!started && !e.repeat && (e.code === "Space" || e.key === "Enter")) {
    startGame();
    return;
  }
  if (e.key === "p" || e.key === "P" || e.key === "Escape") {
    togglePause();
    return;
  }
  const dir = KEY_DIRS[e.key];
  if (dir) {
    e.preventDefault(); // stop the page scrolling
    tryMove(...DIRS[dir]);
  }
});

// Buttons
document.querySelectorAll(".seg button").forEach((btn) => {
  btn.addEventListener("click", () => { setDifficulty(btn.dataset.level); btn.blur(); });
});
document.getElementById("newBtn").addEventListener("click", (e) => {
  if (started) resetGame();
  else startGame();
  e.currentTarget.blur();
});
document.getElementById("startBtn").addEventListener("click", startGame);
revealBtn.addEventListener("click", () => { revealExit(); revealBtn.blur(); });
pauseBtn.addEventListener("click", () => { togglePause(); pauseBtn.blur(); });
document.getElementById("resumeBtn").addEventListener("click", () => setPaused(false));

// On-screen D-pad: tap to move one cell, hold to keep moving
document.querySelectorAll(".dpad .pad-btn").forEach((btn) => {
  let repeatDelay, repeatTimer;
  const [dx, dy] = DIRS[btn.dataset.dir];
  holdButton(btn,
    () => {
      tryMove(dx, dy);
      repeatDelay = setTimeout(() => {
        repeatTimer = setInterval(() => tryMove(dx, dy), 120);
      }, 260);
    },
    () => { clearTimeout(repeatDelay); clearInterval(repeatTimer); }
  );
});

// Swipe on the maze to move
let swipeStart = null;
canvas.addEventListener("pointerdown", (e) => {
  swipeStart = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", (e) => {
  if (!swipeStart) return;
  const dx = e.clientX - swipeStart.x;
  const dy = e.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return; // just a tap
  if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 1 : -1, 0);
  else tryMove(0, dy > 0 ? 1 : -1);
});

// Pause automatically if the player switches tab or app
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !gameOver) setPaused(true);
});

// ---------- Start ----------
const startOverlay = document.getElementById("startOverlay");
const help = setupHelp({
  isActive: () => started && !gameOver,
  isPaused: () => paused,
  setPaused
});

// Build the first maze behind the start screen; the clock starts on PRESS START
visited = new Set(["0,0"]);
createMaze();
gameOver = true;           // blocks moving until the round starts
updateHUD();
requestAnimationFrame(draw);
