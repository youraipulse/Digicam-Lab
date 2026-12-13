// The batch filmstrip: one button per photo, plus remove and add.
import type { App } from '../app';
import { el } from './controls';

export function buildFilmstrip(root: HTMLElement, app: App, openFiles: () => void): void {
  const render = () => {
    root.replaceChildren();
    app.photos.forEach((p, i) => {
      const c = el('canvas', { width: p.thumb.width, height: p.thumb.height, 'aria-hidden': 'true' });
      c.getContext('2d')!.drawImage(p.thumb, 0, 0);
      const pick = el('button', { type: 'button', class: 'film-pick', 'aria-label': `Photo ${i + 1}: ${p.name}${p.stampDate ? `, own date ${p.stampDate}` : ''}` }, c,
        el('span', { class: 'film-num', textContent: String(i + 1).padStart(3, '0') }));
      if (i === app.current) pick.setAttribute('aria-current', 'true');
      pick.addEventListener('click', () => void app.select(i));
      const rm = el('button', { type: 'button', class: 'film-rm', 'aria-label': `Remove photo ${i + 1}`, textContent: '×' });
      rm.addEventListener('click', () => void app.remove(i));
      const li = el('li', { class: 'film-item' }, pick, rm);
      if (p.stampDate) li.append(el('span', { class: 'film-own', textContent: 'own date', 'aria-hidden': 'true' }));
      root.append(li);
    });
    const add = el('button', { type: 'button', class: 'film-add', textContent: '+ Add photos' });
    add.addEventListener('click', openFiles);
    root.append(el('li', { class: 'film-item add' }, add));
  };
  app.on('photos', render);
  app.on('current', render);
}
