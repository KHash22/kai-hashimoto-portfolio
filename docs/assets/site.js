/* Page behaviour that isn't part of the glass selector. */
(() => {
  /* The header floats over dark and light sections, so it takes its colours
     from whichever section is underneath it. */
  const header = document.querySelector('.site-header');
  const sections = [...document.querySelectorAll('main > [data-tone], footer[data-tone]')];
  let queued = false;
  const matchTone = () => {
    queued = false;
    const y = header.offsetTop + header.offsetHeight / 2;
    const under = sections.find(s => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; });
    if (under) header.dataset.tone = under.dataset.tone;
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(matchTone); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);

  /* Home: the project selector swaps the full-screen photo. */
  const stage = document.querySelector('.stage');
  stage?.addEventListener('glass:select', e => {
    stage.querySelectorAll('.stage-photo').forEach(photo => {
      const on = photo.dataset.for === e.detail.id;
      photo.classList.toggle('is-on', on);
      if (on) stage.dataset.tone = photo.dataset.tone;
    });
    queue();
  });

  matchTone();
})();
