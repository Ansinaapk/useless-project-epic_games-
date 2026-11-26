// Small shared helpers used by every page.

// Show touch controls as soon as the page is touched (covers devices the
// CSS "pointer: coarse" check misses, like touch-screen laptops).
window.addEventListener("touchstart", () => document.body.classList.add("is-touch"), { once: true, passive: true });

// Set an element's text and play a little "bump" animation if it changed.
function setStat(id, text) {
  const el = document.getElementById(id);
  if (!el || el.textContent === String(text)) return;
  el.textContent = text;
  el.classList.remove("bump");
  void el.offsetWidth; // restart the animation
  el.classList.add("bump");
}

// Make a button behave like a held key on touch screens and mice.
// onDown runs when pressed, onUp when released (finger lifted or slid off).
function holdButton(btn, onDown, onUp) {
  const press = (e) => {
    e.preventDefault();
    btn.classList.add("pressed");
    if (btn.setPointerCapture && e.pointerId !== undefined) {
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
    }
    onDown();
  };
  const release = () => {
    if (!btn.classList.contains("pressed")) return;
    btn.classList.remove("pressed");
    if (onUp) onUp();
  };
  btn.addEventListener("pointerdown", press);
  btn.addEventListener("pointerup", release);
  btn.addEventListener("pointercancel", release);
  btn.addEventListener("lostpointercapture", release);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}

// "How to play" screen opened from the ? button. It reuses the rules box from the
// start screen, and pauses the game while it's open (resuming when it closes).
//   isActive / isPaused / setPaused: hooks into the game's own state
function setupHelp({ isActive, isPaused, setPaused }) {
  const btn = document.getElementById("helpBtn");
  const overlay = document.getElementById("helpOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const rules = document.querySelector("#startOverlay .howto");
  overlay.querySelector(".howto-slot").replaceWith(rules.cloneNode(true));

  let pausedByHelp = false;
  const isOpen = () => overlay.classList.contains("show");

  function open() {
    overlay.classList.add("show");
    btn.classList.add("is-active");
    if (isActive() && !isPaused()) {
      setPaused(true);
      pausedByHelp = true;
    }
    pauseOverlay.classList.remove("show");   // help screen replaces the pause screen
  }

  function close() {
    overlay.classList.remove("show");
    btn.classList.remove("is-active");
    if (pausedByHelp) {
      pausedByHelp = false;
      setPaused(false);
    } else if (isActive() && isPaused()) {
      pauseOverlay.classList.add("show");
    }
  }

  btn.addEventListener("click", () => { isOpen() ? close() : open(); btn.blur(); });
  overlay.querySelector(".help-close").addEventListener("click", close);
  return { isOpen, open, close };
}

// Shake an element briefly (used when you lose a life / run out of time).
function shake(el) {
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
}
