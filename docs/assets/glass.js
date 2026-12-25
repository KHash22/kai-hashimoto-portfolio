/* Liquid glass selector.
 *
 * Any element with class "glass" becomes a pill with a lens that slides to the
 * chosen item. Children are either links (site nav) or role="tab" buttons that
 * show and hide the panels named in aria-controls.
 *
 * In Chromium the glass bends what is behind it, using a displacement map drawn
 * to match the pill's exact size. Safari and Firefox can't do that yet, so they
 * get a frosted version of the same shape.
 */
(() => {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const canRefract = /Chrom(e|ium)\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#a)');
  document.documentElement.classList.toggle('refracts', canRefract);

  const SVG = 'http://www.w3.org/2000/svg';
  let defs, nextId = 0;

  /* Red and green hold how far each pixel is pushed in x and y. The centre is
     neutral, so labels stay sharp. Only the curved rim bends light. */
  function drawMap(w, h, bevel) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const r = h / 2;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const px = x + .5, py = y + .5;
        const cx = Math.min(Math.max(px, r), w - r);
        const dx = px - cx, dy = py - r;
        const len = Math.hypot(dx, dy) || 1;
        const t = Math.min(Math.max(1 - (r - len) / bevel, 0), 1);
        const push = 1 - Math.sqrt(1 - t * t);
        img.data[i] = 127.5 - 127.5 * push * dx / len;
        img.data[i + 1] = 127.5 - 127.5 * push * dy / len;
        img.data[i + 2] = 128;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL();
  }

  function el(name, attrs, parent) {
    const node = document.createElementNS(SVG, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    parent.append(node);
    return node;
  }

  /* Clear space around the longest label. The lens never reaches further in than
     this, so the chosen label stays readable and only passing ones bend. */
  function clearSpace(items) {
    const range = document.createRange();
    return Math.min(...items.map(item => {
      range.selectNodeContents(item);
      const text = range.getBoundingClientRect();
      return Math.min(item.offsetWidth - text.width, item.offsetHeight - text.height) / 2;
    }));
  }

  function refraction(target, { bevel, strength, after }) {
    const id = `glass-${nextId++}`;
    let size = '';
    return () => {
      const w = target.offsetWidth, h = target.offsetHeight;
      if (!w || !h || size === `${w}x${h}`) return;
      size = `${w}x${h}`;
      if (!defs) {
        const svg = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' }, document.body);
        defs = el('defs', {}, svg);
      }
      document.getElementById(id)?.remove();
      const box = { x: 0, y: 0, width: w, height: h };
      const f = el('filter', { id, ...box, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, defs);
      el('feImage', { href: drawMap(w, h, Math.max(3, Math.min(bevel(), h / 2))), ...box, preserveAspectRatio: 'none', result: 'map' }, f);
      el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: strength(), xChannelSelector: 'R', yChannelSelector: 'G' }, f);
      target.style.backdropFilter = `${after} url(#${id})`;
    };
  }

  function setup(root) {
    const items = [...root.querySelectorAll('a, [role="tab"]')];
    const tabs = items[0].getAttribute('role') === 'tab';
    const body = document.createElement('span');
    const lens = document.createElement('span');
    body.className = 'glass-body';
    lens.className = 'glass-lens';
    root.prepend(body);
    root.append(lens);
    root.classList.add('is-ready');

    const bend = canRefract ? [
      refraction(body, { bevel: () => 24, strength: () => 90, after: 'blur(2.5px) saturate(1.35)' }),
      refraction(lens, { bevel: () => clearSpace(items), strength: () => 2 * clearSpace(items), after: 'brightness(var(--lens-lift))' }),
    ] : [];

    let current = Math.max(0, items.findIndex(i => i.matches('[aria-current="page"], [aria-selected="true"]')));
    const hasCurrent = items.some(i => i.matches('[aria-current="page"], [aria-selected="true"]'));
    let x = 0, v = 0, target = 0, press = 0, pressTo = 0, frame = 0, last = 0;

    const left = i => items[i].offsetLeft - items[0].offsetLeft;
    const paint = () => {
      const stretch = Math.min(Math.abs(v) / 5200, .16);
      lens.style.transform = `translateX(${x}px) scale(${1 + stretch + press * .05}, ${1 - stretch * .55 + press * .1})`;
    };
    const step = now => {
      const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      v += (-460 * (x - target) - 34 * v) * dt;
      x += v * dt;
      press += (pressTo - press) * Math.min(1, dt * 16);
      const done = Math.abs(x - target) < .2 && Math.abs(v) < 4 && Math.abs(press - pressTo) < .01;
      if (done) { x = target; v = 0; press = pressTo; }
      paint();
      frame = done ? 0 : requestAnimationFrame(step);
    };
    const go = to => {
      target = to;
      if (reduceMotion.matches) { x = to; v = 0; press = pressTo = 0; paint(); return; }
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
    };
    const rest = () => {
      root.classList.toggle('no-choice', !hasCurrent && !tabs);
      go(left(current));
    };

    function select(i, focus) {
      if (!tabs) { items[i].click(); return; }
      current = i;
      items.forEach((item, n) => {
        const on = n === i;
        item.setAttribute('aria-selected', on);
        item.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(item.getAttribute('aria-controls'));
        if (panel) panel.hidden = !on;
      });
      if (focus) items[i].focus();
      rest();
      root.dispatchEvent(new CustomEvent('glass:select', { bubbles: true, detail: { index: i, id: items[i].getAttribute('aria-controls') } }));
    }

    /* Drag the lens, or just tap an item. */
    let startX = null, dragging = false, swallowClick = false;
    const nearest = () => items.reduce((best, _, n) => Math.abs(left(n) - target) < Math.abs(left(best) - target) ? n : best, 0);
    root.addEventListener('pointerdown', e => {
      if (e.button) return;
      startX = e.clientX; dragging = false; swallowClick = false; pressTo = 1; go(target);
    });
    root.addEventListener('pointermove', e => {
      if (startX === null) return;
      if (!dragging && Math.abs(e.clientX - startX) > 6) { dragging = true; root.setPointerCapture(e.pointerId); root.classList.remove('no-choice'); }
      if (!dragging) return;
      const at = e.clientX - root.getBoundingClientRect().left - items[0].offsetLeft - lens.offsetWidth / 2;
      go(Math.min(Math.max(at, 0), left(items.length - 1)));
    });
    const release = e => {
      if (startX === null) return;
      startX = null; pressTo = 0;
      if (!dragging) { go(target); return; }
      dragging = false;
      if (e.type === 'pointercancel') { rest(); return; }
      const i = nearest();
      if (!tabs && i === current && hasCurrent) rest(); else select(i);
      swallowClick = true;
      setTimeout(() => { swallowClick = false; });
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    root.addEventListener('click', e => { if (swallowClick && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } }, true);
    root.addEventListener('dragstart', e => e.preventDefault());

    if (tabs) {
      items.forEach((item, i) => item.addEventListener('click', () => select(i)));
      root.addEventListener('keydown', e => {
        const n = items.length;
        const to = { ArrowRight: (current + 1) % n, ArrowLeft: (current + n - 1) % n, Home: 0, End: n - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        select(to, true);
      });
    } else {
      const preview = i => { root.classList.remove('no-choice'); go(left(i)); };
      items.forEach((item, i) => {
        item.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !dragging) preview(i); });
        item.addEventListener('focus', () => { if (item.matches(':focus-visible')) preview(i); });
        item.addEventListener('blur', rest);
      });
      root.addEventListener('pointerleave', () => { if (!dragging) rest(); });
    }

    const measure = () => {
      lens.style.left = `${items[0].offsetLeft}px`;
      lens.style.width = `${items[0].offsetWidth}px`;
      bend.forEach(draw => draw());
      x = target = left(current); v = 0; paint();
    };
    new ResizeObserver(measure).observe(root);
    if (tabs) select(current); else rest();
    measure();
  }

  document.querySelectorAll('.glass').forEach(setup);
})();
