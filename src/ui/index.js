// UI: router de pantallas (título → personaje → pista → carrera → resultados, tienda y ajustes;
// multijugador: título → online → lobby → carrera → resultados → lobby).
// Atajo de URL: ?track=pico|selva|canon&char=tuko[&autopilot=1] salta los menús y entra a la carrera.
// ?room=CODE abre la pantalla online con el código puesto; ?net=local usa BroadcastChannel en vez de MQTT.
import { h } from './dom.js';
import { injectStyles } from './styles.js';
import { createMenuStage } from './menuStage.js';
import { createRaceMode } from './raceMode.js';
import { titleScreen } from './title.js';
import { characterScreen } from './characters.js';
import { trackScreen } from './tracks.js';
import { shopScreen } from './shop.js';
import { settingsScreen } from './settings.js';
import { audio } from '../audio/index.js';
import { onlineScreen } from './online.js';
import { lobbyScreen } from './lobby.js';
import { toast } from './common.js';
import { trackName } from './meta.js';
import { createNetSession, parseRoomCode } from '../net/index.js';

const SCREENS = {
  title: titleScreen, characters: characterScreen, tracks: trackScreen, shop: shopScreen, settings: settingsScreen,
  online: onlineScreen, lobby: lobbyScreen,
};

export function createUI(game, root) {
  injectStyles();
  const params = new URLSearchParams(location.search);
  const fader = h('div', { class: 'cr-fader' });
  root.appendChild(fader);

  let stage = null;
  let menuMode = null;
  let current = null;
  let dim = null;

  // net: NetSession activa (o null); netResults: últimos resultados de la sala (para el lobby)
  const ctx = { game, root, router: null, stage: null, lastCharacter: null, net: null, netResults: null };

  function ensureStage() {
    if (!stage) {
      stage = createMenuStage(game);
      ctx.stage = stage;
      menuMode = { scene: stage.scene, update: (dt, time) => stage.update(dt, time), dispose() {} };
    }
    if (game.mode !== menuMode) {
      game.setMode(menuMode);
      stage.enter();
      audio.playMusic('menu');
    }
  }

  const router = {
    go(name, p) {
      ensureStage();
      current?.dispose?.();
      current?.el.remove();
      dim?.remove();
      const screen = SCREENS[name](ctx, p);
      current = screen;
      ctx.screen = name; // nombre de la pantalla actual (pruebas)
      if (screen.dim) { dim = h('div', { class: 'cr-screen cr-dim cr-blur', style: { opacity: '.85' } }); root.insertBefore(dim, fader); } else dim = null;
      root.insertBefore(screen.el, fader);
      stage.setView(screen.view ?? 'title', screen.offset);
      if (screen.dim && dim) dim.style.pointerEvents = 'none';
    },
  };
  ctx.router = router;

  // transición con fundido (la construcción de la pista bloquea unos ms)
  // `deferred`: fn termina el trabajo en frames posteriores y el fundido se retira cuando acaba
  function fadeThen(fn) {
    fader.classList.add('on');
    setTimeout(() => {
      try { fn(); } finally { requestAnimationFrame(() => requestAnimationFrame(() => fader.classList.remove('on'))); }
    }, 300);
  }

  function clearScreen() {
    current?.dispose?.();
    current?.el.remove();
    dim?.remove();
    current = null; dim = null; ctx.screen = null;
  }

  // pantalla de carga: se pinta antes de construir la pista (la construcción bloquea el hilo unos cientos de ms)
  ctx.startRace = (trackId, characterId, opts) => fadeThen(() => {
    clearScreen();
    const loading = h('div', { class: 'cr-loading' },
      h('div', { class: 'cr-loading__t cr-outline' }, trackName(trackId)),
      h('div', { class: 'cr-loading__bar' }, h('i')),
      h('div', { class: 'cr-loading__s' }, 'Preparando la pista…'));
    root.appendChild(loading);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      try {
        ctx.lastCharacter = characterId;
        stage?.leave();
        game.paused = false;
        game.setMode(createRaceMode(ctx, trackId, characterId, opts));
      } finally {
        loading.remove();
      }
    }));
  });

  ctx.exitRace = (screen = 'title', p) => fadeThen(() => {
    game.paused = false;
    audio.setEngine(-1);
    router.go(screen, p);
  });

  // ---- multijugador: una sola sesión viva; sus listeners globales se desuscriben al cerrarla
  let netUnsubs = [];
  const inRace = () => game.mode !== menuMode;

  ctx.openNet = () => {
    ctx.closeNet();
    const save = game.save.data;
    const net = createNetSession({
      mode: params.get('net') === 'local' ? 'local' : 'mqtt',
      name: save.playerName ?? '',
      characterId: save.selectedCharacter ?? 'tuko',
    });
    ctx.net = net;
    ctx.netResults = null;
    const on = (ev, fn) => netUnsubs.push(net.on(ev, fn));
    on('start', (start) => {
      const slot = start?.slots?.find((s) => s.id === net.selfId);
      if (!slot) return; // entró con la carrera en curso: espera la siguiente
      ctx.startRace(start.trackId, slot.characterId, { net, start });
    });
    on('lobby', () => { if (inRace()) ctx.exitRace('lobby'); });
    on('results', (r) => { ctx.netResults = r; });
    on('left', ({ name } = {}) => toast(root, `${name || 'Un jugador'} salió de la sala`));
    on('host', ({ id, name } = {}) => toast(root, id === net.selfId ? 'Ahora eres el anfitrión' : `Ahora ${name || '?'} es el anfitrión`));
    on('error', ({ message } = {}) => {
      if (ctx.net !== net) return;
      toast(root, message || 'Se perdió la conexión', 4000);
      ctx.closeNet();
      if (inRace()) ctx.exitRace('online');
      else router.go('online');
    });
    return net;
  };

  ctx.closeNet = () => {
    netUnsubs.forEach((u) => u());
    netUnsubs = [];
    const net = ctx.net;
    ctx.net = null;
    try { net?.leave(); } catch (e) { console.warn('[ui] leave', e); }
  };

  /** Link para invitar (conserva net=local para pruebas entre pestañas). */
  ctx.roomLink = (code) => {
    const q = new URLSearchParams({ room: code });
    if (params.get('net') === 'local') q.set('net', 'local');
    return `${location.origin}${location.pathname}?${q}`;
  };

  window.addEventListener('pagehide', () => { try { ctx.net?.leave(); } catch { /* ignorar */ } });

  // Esc en menús = atrás
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && current?.onBack && game.mode === menuMode && !root.querySelector('.cr-dialog')) {
      e.preventDefault();
      audio.play('uiBack');
      current.onBack();
    }
  });

  if (params.get('track')) {
    const trackId = params.get('track');
    const char = params.get('char') ?? game.save.data.selectedCharacter ?? 'tuko';
    ctx.lastCharacter = char;
    game.setMode(createRaceMode(ctx, trackId, char, { autopilot: params.get('autopilot') === '1' }));
  } else if (params.get('room')) {
    router.go('online', { code: parseRoomCode(params.get('room')) ?? '' });
  } else {
    router.go('title');
  }
  window.__ui = { router, ctx };
}
