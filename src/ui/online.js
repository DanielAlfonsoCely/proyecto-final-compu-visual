// Multijugador: apodo, crear sala o unirse con un código de 5 letras.
import { h, button } from './dom.js';
import { ICONS } from './icons.js';
import { topbar, playError, shake } from './common.js';
import { parseRoomCode } from '../net/index.js';

const NAME_MAX = 14;
const CONNECT_TIMEOUT = 20000; // ms; red de seguridad si net nunca resuelve

const ERRORS = {
  not_found: 'No existe esa sala',
  full: 'La sala está llena',
  network: 'No se pudo conectar. Prueba con datos móviles u otra red.',
};
export const netErrorText = (e) => ERRORS[e?.message] ?? ERRORS.network;

/** Normaliza lo que escribe o pega el usuario: código suelto o link con ?room=. */
function cleanCode(v) {
  const m = /[?&]room=([A-Za-z]{5})/.exec(v);
  if (m) return m[1].toUpperCase();
  return v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}

export function onlineScreen(ctx, p = {}) {
  const { game, router } = ctx;
  const save = game.save;
  if (ctx.net) ctx.closeNet(); // llegar aquí siempre deja sin sala
  const back = () => { ctx.closeNet(); router.go('title'); };
  const bar = topbar(game, 'Multijugador', back);

  const nameIn = h('input', { class: 'cr-input', id: 'net-name', type: 'text', maxlength: String(NAME_MAX), placeholder: 'Tu apodo', autocomplete: 'nickname', spellcheck: 'false' });
  nameIn.value = (save.data.playerName ?? '').slice(0, NAME_MAX);
  const saveName = () => {
    save.data.playerName = nameIn.value.trim().slice(0, NAME_MAX);
    save.persist();
  };
  nameIn.addEventListener('change', saveName);

  const codeIn = h('input', { class: 'cr-input cr-input--code', id: 'net-code', type: 'text', placeholder: 'ABCDE', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Código de sala' });
  codeIn.value = cleanCode(p.code ?? '');
  codeIn.addEventListener('input', () => { codeIn.value = cleanCode(codeIn.value); });
  codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });

  const status = h('div', { class: 'cr-net-status', role: 'status', 'aria-live': 'polite' });
  const btnCreate = button('Crear sala', () => connect('create'), { variant: 'green', icon: ICONS.star });
  btnCreate.id = 'btn-create';
  const btnJoin = button('Unirse', () => join(), { variant: 'secondary', icon: ICONS.next });
  btnJoin.id = 'btn-join';

  let busy = false;
  let alive = true;
  function setStatus(text, kind = '') {
    status.textContent = text;
    status.className = `cr-net-status${kind ? ` is-${kind}` : ''}`;
  }
  function setBusy(v) {
    busy = v;
    for (const el of [btnCreate, btnJoin, nameIn, codeIn]) el.disabled = v;
  }

  function join() {
    if (!parseRoomCode(codeIn.value)) {
      playError();
      shake(codeIn);
      setStatus(codeIn.value.length === 5 ? 'Código no válido' : 'El código tiene 5 letras', 'error');
      codeIn.focus();
      return;
    }
    connect('join');
  }

  async function connect(kind) {
    if (busy) return;
    if (!nameIn.value.trim()) nameIn.value = `Piloto${Math.floor(10 + Math.random() * 90)}`;
    saveName();
    setBusy(true);
    setStatus('Conectando…', 'busy');
    let net = null;
    let timer = 0;
    try {
      net = ctx.openNet();
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('network')), CONNECT_TIMEOUT); });
      await Promise.race([kind === 'create' ? net.createRoom() : net.joinRoom(codeIn.value), timeout]);
      if (!alive || ctx.net !== net) return; // el usuario salió mientras conectaba
      router.go('lobby');
    } catch (e) {
      console.warn('[ui] red:', e);
      if (net && ctx.net === net) ctx.closeNet();
      if (!alive) return;
      playError();
      setStatus(netErrorText(e), 'error');
      setBusy(false);
    } finally {
      clearTimeout(timer);
    }
  }

  const panel = h('div', { class: 'cr-panel cr-net-panel' },
    h('label', { class: 'cr-h3', for: 'net-name' }, 'Tu apodo'),
    nameIn,
    h('div', { class: 'cr-sep', style: { margin: '16px 0 12px' } }),
    btnCreate,
    h('div', { class: 'cr-net-or' }, h('span', {}, 'o únete con un código')),
    h('div', { class: 'cr-net-join' }, codeIn, btnJoin),
    status);
  const el = h('div', { class: 'cr-screen cr-enter' }, bar.el, h('div', { class: 'cr-net-wrap' }, panel));
  if (p.code) setTimeout(() => btnJoin.focus(), 0);
  return {
    el, view: 'title', dim: true, onBack: back,
    dispose() { alive = false; },
  };
}
