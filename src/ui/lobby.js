// Sala multijugador: código e invitación, lista de pilotos, tu personaje y ajustes del anfitrión.
import { h, button } from './dom.js';
import { ICONS } from './icons.js';
import { topbar, toast } from './common.js';
import { TRACKS, getCharacter } from './meta.js';
import { CHARACTERS, TRACK_ORDER, RACERS_PER_RACE } from '../core/data.js';
import { getPortrait } from './portraits.js';
import { audio } from '../audio/index.js';

function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  // respaldo para contextos sin Clipboard API (http en la red local)
  const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
}

export function lobbyScreen(ctx) {
  const { game, router, root } = ctx;
  const net = ctx.net;
  if (!net) { setTimeout(() => router.go('online'), 0); return { el: h('div', { class: 'cr-screen' }), view: 'title', dim: true }; }
  const save = game.save;
  const leave = () => { ctx.closeNet(); router.go('online'); };
  const bar = topbar(game, 'Sala', leave);

  let myChar = net.players.find((p) => p.id === net.selfId)?.characterId ?? save.data.selectedCharacter;
  let starting = false;
  let startTimer = 0;

  // ---- código e invitación
  const codeEl = h('div', { class: 'cr-lobby-code__v', id: 'lobby-code' }, net.code ?? '-----');
  const copyBtn = button('Copiar link', () => {
    copyText(ctx.roomLink(net.code)).then(() => toast(root, 'Link copiado'), () => toast(root, ctx.roomLink(net.code), 6000));
  }, { variant: 'secondary', icon: ICONS.copy });
  copyBtn.id = 'btn-copy';
  const codeBox = h('div', { class: 'cr-panel cr-lobby-code' }, h('div', { class: 'cr-h3' }, 'Código de sala'), codeEl, copyBtn);

  // ---- secciones que se repintan con 'roster'
  const playersHead = h('div', { class: 'cr-h3' });
  const playersList = h('div', { class: 'cr-lobby-players', id: 'lobby-players' });
  const lastRace = h('div', { class: 'cr-lobby-last' });
  const playersBox = h('div', { class: 'cr-panel cr-lobby-box' }, playersHead, playersList, lastRace);

  const charRow = h('div', { class: 'cr-lobby-chars' });
  const charName = h('div', { class: 'cr-lobby-chars__n' });
  const trackRow = h('div', { class: 'cr-lobby-tracks' });
  const botsSwitch = h('button', { class: 'cr-switch', type: 'button', role: 'switch', id: 'net-bots' }, h('i'));
  botsSwitch.addEventListener('click', () => {
    if (!net.isHost) return;
    audio.play('uiClick');
    net.setSettings({ bots: !net.settings.bots });
    render();
  });
  const botsRow = h('label', { class: 'cr-lobby-switch' }, h('span', {}, 'Rellenar con IA'), botsSwitch);
  const actions = h('div', { class: 'cr-lobby-actions' });
  const setupBox = h('div', { class: 'cr-panel cr-lobby-box' },
    h('div', { class: 'cr-h3' }, 'Tu piloto'), charRow, charName,
    h('div', { class: 'cr-sep', style: { margin: '12px 0 10px' } }),
    h('div', { class: 'cr-h3' }, 'Pista'), trackRow, botsRow,
    actions);

  const unlocked = CHARACTERS.filter((c) => save.data.unlockedCharacters.includes(c.id));
  if (!unlocked.some((c) => c.id === myChar)) myChar = unlocked[0]?.id ?? 'tuko';
  const charBtns = unlocked.map((c) => {
    const b = h('button', { class: 'cr-dot', type: 'button', title: c.name, 'aria-label': c.name, 'data-char': c.id,
      style: { backgroundImage: `url(${getPortrait(game, c.id)})` }, onClick: () => pickChar(c.id) });
    charRow.appendChild(b);
    return b;
  });
  function pickChar(id) {
    if (id === myChar) return;
    audio.play('uiClick');
    myChar = id;
    save.data.selectedCharacter = id;
    save.persist();
    net.setCharacter(id);
    render();
  }
  function stepChar(d) {
    const i = unlocked.findIndex((c) => c.id === myChar);
    pickChar(unlocked[(i + d + unlocked.length) % unlocked.length].id);
  }
  const prevChar = button(null, () => stepChar(-1), { variant: 'ghost', icon: ICONS.back, cls: 'cr-btn--round cr-lobby-chars__arrow', title: 'Anterior', sound: null });
  const nextChar = button(null, () => stepChar(1), { variant: 'ghost', icon: ICONS.next, cls: 'cr-btn--round cr-lobby-chars__arrow', title: 'Siguiente', sound: null });
  charRow.prepend(prevChar);
  charRow.append(nextChar);
  if (myChar !== net.players.find((p) => p.id === net.selfId)?.characterId) net.setCharacter(myChar);

  const trackBtns = TRACK_ORDER.map((id) => {
    const t = TRACKS[id];
    const b = h('button', { class: 'cr-lobby-track', type: 'button', 'data-track': id,
      style: { background: `linear-gradient(160deg, ${t.colors[1]}, ${t.colors[0]})` },
      onClick: () => {
        if (!net.isHost || net.settings.trackId === id) return;
        audio.play('uiClick');
        net.setSettings({ trackId: id });
        render();
      } },
    h('span', { class: 'cr-lobby-track__n cr-outline' }, t.name),
    h('span', { class: 'cr-lobby-track__t' }, t.themeName));
    trackRow.appendChild(b);
    return b;
  });

  function playerRow(p) {
    const me = p.id === net.selfId;
    return h('div', { class: `cr-lobby-player${me ? ' is-me' : ''}`, 'data-id': p.id },
      h('img', { src: getPortrait(game, p.characterId), alt: '' }),
      h('div', { class: 'cr-lobby-player__txt' },
        h('div', { class: 'cr-lobby-player__n' }, p.name || 'Piloto', me ? h('span', { class: 'cr-muted' }, ' (tú)') : null),
        h('div', { class: 'cr-lobby-player__c' }, getCharacter(p.characterId).name)),
      p.isHost ? h('span', { class: 'cr-lobby-crown', title: 'Anfitrión', html: ICONS.crown }) : null);
  }

  function render() {
    const players = [...(net.players ?? [])].sort((a, b) => (b.isHost - a.isHost) || (a.joinedAt - b.joinedAt));
    const host = net.isHost;
    const s = net.settings ?? {};
    codeEl.textContent = net.code ?? '-----';
    playersHead.textContent = `Pilotos ${players.length}/${RACERS_PER_RACE}`;
    playersList.replaceChildren(...players.map(playerRow));
    const w = ctx.netResults?.list?.[0];
    lastRace.replaceChildren(...(w ? [h('span', { html: ICONS.trophy, style: { display: 'inline-flex' } }), `Última carrera: ganó ${w.name || getCharacter(w.characterId).name}`] : []));

    charBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.char === myChar));
    charName.textContent = getCharacter(myChar).name;

    trackBtns.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.track === s.trackId);
      b.disabled = !host;
    });
    trackRow.classList.toggle('is-readonly', !host);
    botsSwitch.setAttribute('aria-checked', s.bots ? 'true' : 'false');
    botsSwitch.classList.toggle('on', !!s.bots);
    botsSwitch.disabled = !host;
    botsRow.classList.toggle('is-readonly', !host);

    const racing = net.phase === 'racing';
    if (host) {
      const alone = players.length < 2 && !s.bots;
      const start = button(starting ? 'Iniciando…' : 'Iniciar carrera', () => {
        if (starting) return;
        starting = true;
        net.startRace();
        render();
        // si 'start' nunca llega, se vuelve a habilitar el botón
        startTimer = setTimeout(() => { starting = false; render(); }, 10000);
      }, { variant: 'green', icon: ICONS.flag });
      start.id = 'btn-start';
      start.disabled = alone || racing || starting;
      actions.replaceChildren(...[start, alone ? h('div', { class: 'cr-lobby-wait' }, 'Activa la IA o espera a otro jugador') : null].filter(Boolean));
    } else {
      actions.replaceChildren(h('div', { class: 'cr-lobby-wait', id: 'lobby-wait' },
        racing ? 'Carrera en curso, entras en la siguiente' : 'Esperando al anfitrión…'));
    }
  }

  const unsubs = [
    net.on('roster', () => { if (net.phase === 'lobby') starting = false; render(); }),
    net.on('host', () => render()),
  ];
  render();

  const leaveBtn = button('Salir', leave, { variant: 'danger', icon: ICONS.home, sound: 'uiBack' });
  leaveBtn.id = 'btn-leave';
  const el = h('div', { class: 'cr-screen cr-enter' }, bar.el,
    h('div', { class: 'cr-lobby' },
      h('div', { class: 'cr-lobby__col' }, codeBox, playersBox),
      h('div', { class: 'cr-lobby__col' }, setupBox, leaveBtn)));
  return {
    el, view: 'title', dim: true,
    dispose() { clearTimeout(startTimer); unsubs.forEach((u) => u?.()); },
  };
}
