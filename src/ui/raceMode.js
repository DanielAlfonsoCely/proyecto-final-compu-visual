// Modo carrera: crea la carrera, el HUD, la pausa (la UI es la dueña) y los resultados.
// En multijugador (opts.net) la pausa es solo un menú superpuesto: el juego nunca se congela.
import { createRace } from '../gameplay/index.js';
import { EVENTS } from '../core/contracts.js';
import { h, button, formatTime } from './dom.js';
import { ICONS } from './icons.js';
import { createHud } from './hud.js';
import { applyRaceEnd, resultsScreen } from './results.js';
import { trackName, getCharacter } from './meta.js';
import { isTouchDevice } from './dom.js';
import { audio } from '../audio/index.js';

export function createRaceMode(ctx, trackId, characterId, { autopilot = false, net = null, start = null } = {}) {
  const { game, root } = ctx;
  const race = createRace(game, { trackId, characterId, autopilot, net, start });
  const hud = createHud(game, race, { characterId, touch: isTouchDevice() });
  root.appendChild(hud.el);
  let pauseEl = null;
  let ended = false;
  let resultsEl = null;
  let resultsView = null;
  const timers = [];
  const unsubs = [];

  // multijugador: menú superpuesto sin congelar la simulación
  let netMenu = null;
  function setNetMenu(v) {
    if (ended || !!netMenu === v) return;
    if (v) {
      netMenu = h('div', { class: 'cr-screen cr-pause cr-dim' },
        h('div', { class: 'cr-panel' },
          h('h2', { class: 'cr-title' }, 'Menú'),
          h('div', { class: 'cr-pause__info' }, `${trackName(trackId)}  ·  La carrera sigue en marcha`),
          button('Continuar', () => setNetMenu(false), { variant: 'green', icon: ICONS.play }),
          button('Salir de la sala', () => { ctx.closeNet(); ctx.exitRace('title'); }, { variant: 'danger', icon: ICONS.home, sound: 'uiBack' })));
      netMenu.querySelectorAll('.cr-btn')[0].id = 'btn-resume';
      netMenu.querySelectorAll('.cr-btn')[1].id = 'btn-exit';
      root.appendChild(netMenu);
    } else {
      netMenu.remove();
      netMenu = null;
    }
  }

  function setPaused(v) {
    if (net) { setNetMenu(v); return; }
    if (ended || game.paused === v) return;
    game.paused = v;
    race.pause?.(v);
    game.events.emit(EVENTS.PAUSE, { paused: v });
    if (v) {
      pauseEl = h('div', { class: 'cr-screen cr-pause cr-dim cr-blur' },
        h('div', { class: 'cr-panel' },
          h('h2', { class: 'cr-title' }, 'Pausa'),
          h('div', { class: 'cr-pause__info' }, `${trackName(trackId)}  ·  ${getCharacter(characterId).name}  ·  ${formatTime(race.getPlayerState?.()?.time ?? race.raceTime ?? 0)}`),
          h('div', { class: 'cr-pause__keys' }, ['←→ Girar', 'Espacio Catapulta/derrape', '↑ Truco', 'E Objeto', 'Q Poder', 'C Mirar atrás', 'Esc Pausa'].map((x) => h('span', {}, x))),
          button('Reanudar', () => setPaused(false), { variant: 'green', icon: ICONS.play }),
          button('Reiniciar', () => ctx.startRace(trackId, characterId), { variant: 'secondary', icon: ICONS.retry }),
          button('Salir', () => ctx.exitRace('tracks'), { variant: 'danger', icon: ICONS.home, sound: 'uiBack' })));
      pauseEl.querySelector('.cr-btn').id = 'btn-resume';
      pauseEl.querySelectorAll('.cr-btn')[1].id = 'btn-restart';
      pauseEl.querySelectorAll('.cr-btn')[2].id = 'btn-exit';
      root.appendChild(pauseEl);
    } else {
      pauseEl?.remove();
      pauseEl = null;
    }
  }
  const togglePause = () => (net ? setNetMenu(!netMenu) : setPaused(!game.paused));
  hud.onPause = togglePause;

  unsubs.push(game.events.on(EVENTS.RACE_END, (payload) => {
    if (ended) return;
    if (game.paused) setPaused(false);
    if (netMenu) setNetMenu(false);
    ended = true;
    const sum = applyRaceEnd(game, race, trackId, payload);
    ctx.lastCharacter = characterId;
    timers.push(setTimeout(() => {
      hud.setHidden(true);
      resultsView = resultsScreen(ctx, sum, { net });
      resultsEl = resultsView.el;
      root.appendChild(resultsEl);
    }, 2300));
  }));

  const onVis = () => { if (document.hidden && !net) setPaused(true); };
  document.addEventListener('visibilitychange', onVis);

  const mode = {
    scene: race.scene,
    race, // expuesto para pruebas (tests/smoke.mjs)
    // en línea la carrera va al ritmo del reloj real aunque haya pocos fps o la pestaña esté oculta;
    // las físicas se subdividen en pasos de 1/30 s, así que un frame largo no las rompe
    maxDt: net ? 1 : undefined,
    runHidden: !!net,
    setPaused,
    update(dt, time) {
      if (game.input.edges.pause) togglePause();
      if (!game.paused) race.update(dt, time);
      hud.update(dt);
    },
    dispose() {
      timers.forEach(clearTimeout);
      unsubs.forEach((u) => u());
      document.removeEventListener('visibilitychange', onVis);
      resultsView?.dispose?.();
      resultsEl?.remove();
      pauseEl?.remove();
      netMenu?.remove();
      hud.dispose();
      if (game.paused) { game.paused = false; game.events.emit(EVENTS.PAUSE, { paused: false }); }
      audio.setEngine(-1);
      race.dispose();
    },
  };
  return mode;
}
