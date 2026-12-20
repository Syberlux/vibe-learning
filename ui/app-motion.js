(() => {
  const desktop = window.vibeDesktop;
  if (desktop) {
    document.documentElement.classList.add('vibe-desktop');
    const drag = document.createElement('div');
    drag.className = 'desktop-drag';
    drag.setAttribute('aria-hidden', 'true');
    const controls = document.createElement('div');
    controls.className = 'desktop-controls';
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', '窗口');
    controls.innerHTML = [
      ['minimize', '最小化'], ['maximize', '最大化'], ['close', '关闭窗口'],
    ].map(([action, label]) => '<button type="button" data-window="' + action + '" title="' + label +
      '" aria-label="' + label + '"><span aria-hidden="true"></span></button>').join('');
    document.body.append(drag, controls);

    const maximize = controls.querySelector('[data-window="maximize"]');
    function updateMaximize(maximized) {
      const label = maximized ? '还原窗口' : '最大化';
      maximize.toggleAttribute('data-restored', maximized);
      maximize.title = label;
      maximize.setAttribute('aria-label', label);
    }
    desktop.state().then(updateMaximize);
    controls.addEventListener('click', async (event) => {
      const action = event.target.closest('button')?.dataset.window;
      if (action === 'minimize') await desktop.minimize();
      if (action === 'maximize') updateMaximize(await desktop.maximize());
      if (action === 'close') await desktop.close();
    });
  }

  const light = document.querySelector('.glass-light');
  const home = document.getElementById('home');
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)');
  function tilt(node, x, y, amount) {
    if (!node) return;
    node.style.setProperty('--pitch', `${-y * amount}deg`);
    node.style.setProperty('--yaw', `${x * amount}deg`);
  }

  function paint(x, y) {
    tilt(light, x, y, 4);
    tilt(home, x, y, 3);
  }

  function reset() {
    paint(0, 0);
  }

  window.addEventListener('pointermove', (e) => {
    if (!motion.matches || e.pointerType !== 'mouse') return;
    paint(e.clientX / window.innerWidth * 2 - 1, e.clientY / window.innerHeight * 2 - 1);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', reset);
  window.addEventListener('blur', reset);
  motion.addEventListener('change', reset);
})();
