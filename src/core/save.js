// Progreso guardado en localStorage. Todo acceso va en try/catch (modo privado, storage bloqueado).
import { MAX_UPGRADE_LEVEL, CHARACTERS, UPGRADES, TRACK_ORDER } from './data.js';

const KEY = 'cumbre-rush-save-v1';

function defaults() {
  return {
    coins: 0,
    upgradesByChar: {},     // { characterId: {engine, accel, handling, boost} }
    unlockedCharacters: ['tuko', 'mora', 'chispa'],
    unlockedTracks: ['pico'],
    bestTimes: {},          // { trackId: seconds }
    bestPositions: {},      // { trackId: position }
    selectedCharacter: 'tuko',
    settings: { music: 0.6, sfx: 0.8 },
  };
}

export class SaveData {
  constructor() {
    this.data = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = { ...defaults(), ...JSON.parse(raw) };
    } catch { /* sin storage: se juega sin guardar */ }
    // Modo pruebas: abrir el juego con ?unlockall=1 desbloquea y mejora todo
    try {
      if (new URLSearchParams(location.search).has('unlockall')) this.unlockAll();
    } catch { /* sin location */ }
    // Migración v1: las mejoras eran globales; se copian a cada personaje desbloqueado
    if (this.data.upgrades) {
      for (const id of this.data.unlockedCharacters) this.data.upgradesByChar[id] ??= { ...this.data.upgrades };
      delete this.data.upgrades;
      this.persist();
    }
  }

  /** Mejoras de un personaje: {engine, accel, handling, boost} */
  getUpgrades(characterId) {
    return { engine: 0, accel: 0, handling: 0, boost: 0, ...this.data.upgradesByChar[characterId] };
  }

  persist() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignorar */ }
  }

  addCoins(n) { this.data.coins += n; this.persist(); }

  spend(n) {
    if (this.data.coins < n) return false;
    this.data.coins -= n;
    this.persist();
    return true;
  }

  setUpgrade(characterId, stat, level) {
    const u = this.getUpgrades(characterId);
    u[stat] = Math.min(MAX_UPGRADE_LEVEL, level);
    this.data.upgradesByChar[characterId] = u;
    this.persist();
  }

  unlock(listName, id) {
    const list = this.data[listName];
    if (!list.includes(id)) { list.push(id); this.persist(); }
  }

  /** Solo para pruebas: todos los personajes y pistas, mejoras al máximo y monedas de sobra. */
  unlockAll() {
    const d = this.data;
    d.unlockedCharacters = CHARACTERS.map((c) => c.id);
    d.unlockedTracks = [...TRACK_ORDER];
    for (const c of CHARACTERS) {
      d.upgradesByChar[c.id] = Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, MAX_UPGRADE_LEVEL]));
    }
    d.coins = Math.max(d.coins, 99999);
    this.persist();
  }

  reset() { this.data = defaults(); this.persist(); }
}
