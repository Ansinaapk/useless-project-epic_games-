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

// Shake an element briefly (used when you lose a life / run out of time).
function shake(el) {
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
}
