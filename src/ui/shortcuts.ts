// Keyboard: Space hold to compare, Ctrl/Cmd+S export, R randomize,
// left/right arrows switch photos.
import type { App } from '../app';

/** Elements that need their own keys (typing, sliders, menus...). */
function ownsKeys(t: EventTarget | null): boolean {
  const e = t as HTMLElement | null;
  if (!e || !e.closest) return false;
  return !!e.closest('input, textarea, select, [contenteditable="true"], [role="slider"], [role="radiogroup"], [role="tablist"], [role="menu"], [role="listbox"], dialog');
}

/** Space activates focused buttons, so compare only takes Space when no control has focus. */
function spaceFree(t: EventTarget | null): boolean {
  const e = t as HTMLElement | null;
  if (!e || e === document.body || e.id === 'view' || e.id === 'panel') return true;
  return !e.closest('button, a, input, textarea, select, summary, [role="slider"], [role="menu"], [role="listbox"], [tabindex]');
}

export function installShortcuts(app: App): void {
  let spaceHeld = false;
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void app.exportCurrent();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' && spaceFree(e.target)) {
      e.preventDefault();
      if (!spaceHeld) {
        spaceHeld = true;
        app.setView({ compare: true });
      }
      return;
    }
    if (ownsKeys(e.target)) return;
    const key = e.key.toLowerCase();
    if (key === 'r' && !e.repeat) {
      app.randomize();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      app.step(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && spaceHeld) {
      e.preventDefault();
      spaceHeld = false;
      app.setView({ compare: false });
    }
  });
  window.addEventListener('blur', () => {
    if (spaceHeld) {
      spaceHeld = false;
      app.setView({ compare: false });
    }
  });
}
