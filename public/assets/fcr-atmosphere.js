/* Presentation only: no network, auth, accounts, cookies, or stored state. */
const motionControl = document.querySelector('[data-fcr-scene-motion]');
if (motionControl) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;
  const render = () => {
    const reduce = reduced.matches;
    document.body.dataset.fcrMotion = paused || reduce ? 'paused' : 'playing';
    motionControl.hidden = reduce;
    motionControl.textContent = paused ? 'Play scene motion' : 'Pause scene motion';
  };
  motionControl.addEventListener('click', () => { paused = !paused; render(); });
  reduced.addEventListener('change', render);
  render();
}

const inspectView = document.querySelector('[data-fcr-open-vista]');
const panorama = document.getElementById('fcr-vista');
if (inspectView && typeof panorama?.showModal === 'function') {
  inspectView.hidden = false;
  inspectView.addEventListener('click', () => panorama.showModal());
  panorama.addEventListener('close', () => inspectView.focus());
}
