'use strict';
/*
 * ============================================================
 *  BOT: un giocatore automatico molto semplice
 * ============================================================
 * Strategia:
 *  - se apre il giro: gioca la sua carta singola più bassa
 *    (alla prima giocata della partita gioca il 3♠, obbligatorio);
 *  - se deve rispondere: gioca la combinazione più bassa dello STESSO
 *    tipo che batte quella sul tavolo;
 *  - non usa mai le bombe, tranne per rispondere a una bomba già sul tavolo;
 *  - se non ha niente da giocare, passa.
 */

const R = require('./regole');

/** Raggruppa le carte (senza jolly) per valore: [[rango, [carte...]], ...] crescente. */
function gruppiPerValore(carte) {
  const gruppi = new Map();
  for (const c of carte) {
    if (R.eJolly(c)) continue;
    if (!gruppi.has(c.rango)) gruppi.set(c.rango, []);
    gruppi.get(c.rango).push(c);
  }
  return [...gruppi.entries()].sort((a, b) => a[0] - b[0]);
}

/**
 * Decide la mossa del bot.
 * @param mano          le carte del bot
 * @param tavolo        la combinazione sul tavolo ({ tipo, numero, valore }) o null
 * @param serve3Picche  true se la giocata deve contenere il 3♠
 * @returns un array di id di carte da giocare, oppure null per passare
 */
function sceltaBot(mano, tavolo, serve3Picche = false) {
  const carte = R.ordinaCarte(mano);
  if (carte.length === 0) return null;

  // --- Apertura del giro ---
  if (!tavolo) {
    if (serve3Picche) {
      const tre = carte.find(R.e3Picche);
      if (tre) return [tre.id];
    }
    return [carte[0].id];
  }

  // --- Risposta ---
  switch (tavolo.tipo) {
    case 'singola': {
      const c = carte.find((x) => x.rango > tavolo.valore);
      return c ? [c.id] : null;
    }
    case 'coppia':
    case 'tris':
    case 'bomba': {
      // Cerca il valore più basso, più alto di quello sul tavolo,
      // di cui ha abbastanza carte.
      for (const [rango, gruppo] of gruppiPerValore(carte)) {
        if (rango > tavolo.valore && gruppo.length >= tavolo.numero) {
          return gruppo.slice(0, tavolo.numero).map((c) => c.id);
        }
      }
      return null;
    }
    case 'scala': {
      const lunghezza = tavolo.numero;
      const perValore = new Map(gruppiPerValore(carte));
      // Prova come carta più alta tutti i valori, dal più basso possibile.
      for (let alta = tavolo.valore + 1; alta <= R.RANGO_2; alta++) {
        const bassa = alta - lunghezza + 1;
        if (bassa < 3) continue;
        const scelta = [];
        for (let r = bassa; r <= alta; r++) {
          if (!perValore.has(r)) break;
          scelta.push(perValore.get(r)[0].id);
        }
        if (scelta.length === lunghezza) return scelta;
      }
      return null;
    }
    default:
      return null;
  }
}

module.exports = { sceltaBot };
