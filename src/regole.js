'use strict';
/*
 * ============================================================
 *  REGOLE DEL MURLAN: carte e combinazioni
 * ============================================================
 * Questo file contiene SOLO la logica delle carte:
 *   - come è fatto un mazzo
 *   - come si riconosce una combinazione (singola, coppia, tris, scala, bomba)
 *   - quando una combinazione ne batte un'altra
 * Non sa nulla di giocatori, turni o rete: così è facile da testare
 * (vedi test/regole.test.js).
 *
 * Una carta è un oggetto così:
 *   { id: '10♥#0', rango: 10, seme: '♥' }
 *   - id:    identificativo unico (con 2 mazzi esistono due 10♥: '#0' e '#1')
 *   - rango: valore numerico usato per i confronti (vedi tabella sotto)
 *   - seme:  '♠', '♥', '♦', '♣' oppure null per i jolly
 */

// I quattro semi. L'ordine serve solo per ordinare le carte in mano:
// per il gioco i semi NON contano.
const SEMI = ['♠', '♥', '♦', '♣'];

// Valori numerici (rango) dal più basso al più alto:
// 3 4 5 6 7 8 9 10  J  Q  K  A  2  jolly nero  jolly rosso
// 3 4 5 6 7 8 9 10 11 12 13 14 15     16          17
const RANGO_J = 11;
const RANGO_Q = 12;
const RANGO_K = 13;
const RANGO_A = 14;
const RANGO_2 = 15;
const JOLLY_NERO = 16;
const JOLLY_ROSSO = 17;

// Come si scrive ogni rango sulla carta.
const ETICHETTE = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2',
  16: 'Jolly', 17: 'Jolly',
};

// ------------------------------------------------------------
//  Creazione delle carte
// ------------------------------------------------------------

/** Crea una carta dato rango, seme e numero del mazzo (0 o 1). */
function nuovaCarta(rango, seme, mazzo = 0) {
  let codice;
  if (rango === JOLLY_NERO) codice = 'JN';
  else if (rango === JOLLY_ROSSO) codice = 'JR';
  else codice = ETICHETTE[rango] + seme;
  return { id: `${codice}#${mazzo}`, rango, seme };
}

/**
 * Crea uno o più mazzi completi (52 carte + 2 jolly ciascuno).
 * creaMazzi(1) -> 54 carte, creaMazzi(2) -> 108 carte.
 */
function creaMazzi(numeroMazzi) {
  const carte = [];
  for (let mazzo = 0; mazzo < numeroMazzi; mazzo++) {
    for (const seme of SEMI) {
      for (let rango = 3; rango <= RANGO_2; rango++) {
        carte.push(nuovaCarta(rango, seme, mazzo));
      }
    }
    carte.push(nuovaCarta(JOLLY_NERO, null, mazzo));
    carte.push(nuovaCarta(JOLLY_ROSSO, null, mazzo));
  }
  return carte;
}

/**
 * Comodità per i test: crea una carta da un testo.
 *   carta('10♥')  carta('A♠')  carta('2♣')
 *   carta('JN') = jolly nero,  carta('JR') = jolly rosso
 *   carta('K♦', 1) = K di quadri del secondo mazzo
 */
function carta(testo, mazzo = 0) {
  if (testo === 'JN') return nuovaCarta(JOLLY_NERO, null, mazzo);
  if (testo === 'JR') return nuovaCarta(JOLLY_ROSSO, null, mazzo);
  const seme = testo.slice(-1);
  const etichetta = testo.slice(0, -1);
  const rango = Number(Object.keys(ETICHETTE).find((r) => ETICHETTE[r] === etichetta));
  if (!SEMI.includes(seme) || !rango || rango > RANGO_2) {
    throw new Error(`Carta non valida: ${testo}`);
  }
  return nuovaCarta(rango, seme, mazzo);
}

// ------------------------------------------------------------
//  Piccole funzioni di utilità
// ------------------------------------------------------------

function eJolly(c) {
  return c.rango === JOLLY_NERO || c.rango === JOLLY_ROSSO;
}

function e3Picche(c) {
  return c.rango === 3 && c.seme === '♠';
}

/** Nome leggibile di una carta, es. "10♥" o "Jolly rosso". */
function nomeCarta(c) {
  if (c.rango === JOLLY_NERO) return 'Jolly nero';
  if (c.rango === JOLLY_ROSSO) return 'Jolly rosso';
  return ETICHETTE[c.rango] + c.seme;
}

/** Restituisce una COPIA delle carte ordinate per valore (e poi per seme). */
function ordinaCarte(carte) {
  return [...carte].sort(
    (a, b) => a.rango - b.rango || SEMI.indexOf(a.seme) - SEMI.indexOf(b.seme)
  );
}

// ------------------------------------------------------------
//  Riconoscimento delle combinazioni
// ------------------------------------------------------------

/**
 * Guarda un gruppo di carte e dice che combinazione è.
 *
 * Se è valida restituisce:   { tipo, numero, valore }
 *   - tipo:   'singola' | 'coppia' | 'tris' | 'scala' | 'bomba'
 *   - numero: quante carte (serve per confrontare le scale)
 *   - valore: il rango che conta per il confronto
 *             (per la scala è la carta più alta)
 * Se NON è valida restituisce: { errore: 'spiegazione in italiano' }
 */
function riconosciCombinazione(carte) {
  const n = carte.length;
  if (n === 0) return { errore: 'Seleziona almeno una carta.' };

  // Singola: qualsiasi carta da sola, jolly compresi.
  if (n === 1) return { tipo: 'singola', numero: 1, valore: carte[0].rango };

  // Da qui in poi le carte sono almeno 2: i jolly non sono ammessi.
  if (carte.some(eJolly)) {
    return { errore: 'I jolly si possono giocare solo come carta singola.' };
  }

  // Ranghi in ordine crescente, es. [7, 7, 7]
  const ranghi = carte.map((c) => c.rango).sort((a, b) => a - b);
  const tuttiUguali = ranghi.every((r) => r === ranghi[0]);

  if (tuttiUguali) {
    if (n === 2) return { tipo: 'coppia', numero: 2, valore: ranghi[0] };
    if (n === 3) return { tipo: 'tris', numero: 3, valore: ranghi[0] };
    if (n === 4) return { tipo: 'bomba', numero: 4, valore: ranghi[0] };
    return {
      errore: 'Più di 4 carte dello stesso valore non formano una combinazione valida.',
    };
  }

  // Carte di valori diversi: l'unica possibilità è una scala (almeno 5 carte).
  if (n === 2) return { errore: 'Una coppia deve avere 2 carte dello stesso valore.' };
  if (n === 3) return { errore: 'Un tris deve avere 3 carte dello stesso valore.' };
  if (n === 4) {
    return {
      errore: 'Con 4 carte puoi giocare solo una bomba (4 carte dello stesso valore). Le scale hanno almeno 5 carte.',
    };
  }

  // Controllo della scala: valori tutti diversi e consecutivi.
  // Dato che il 2 vale 15 (subito dopo l'asso, 14), J-Q-K-A-2 risulta
  // consecutiva, mentre K-A-2-3-4 no (dopo il 2 c'è il "salto" a 3).
  for (let i = 1; i < n; i++) {
    if (ranghi[i] === ranghi[i - 1]) {
      return { errore: 'Una scala non può contenere due carte dello stesso valore.' };
    }
    if (ranghi[i] !== ranghi[i - 1] + 1) {
      return {
        errore: 'Le carte di una scala devono avere valori consecutivi (il 2 può stare solo dopo l\'asso, es. J-Q-K-A-2).',
      };
    }
  }
  return { tipo: 'scala', numero: n, valore: ranghi[n - 1] };
}

// ------------------------------------------------------------
//  Confronto tra combinazioni
// ------------------------------------------------------------

/** "una coppia", "una scala di 6 carte"... usato nei messaggi. */
function descriviTipo(comb) {
  switch (comb.tipo) {
    case 'singola': return 'una carta singola';
    case 'coppia': return 'una coppia';
    case 'tris': return 'un tris';
    case 'scala': return `una scala di ${comb.numero} carte`;
    case 'bomba': return 'una bomba';
    default: return 'una combinazione';
  }
}

/**
 * Può la combinazione "nuova" essere giocata sopra quella sul "tavolo"?
 *   - tavolo = null significa tavolo vuoto: va bene qualsiasi combinazione.
 * Restituisce { ok: true } oppure { ok: false, motivo: '...' }.
 */
function confrontaCombinazioni(nuova, tavolo) {
  if (!tavolo) return { ok: true };

  // La bomba si può giocare sopra qualsiasi cosa...
  if (nuova.tipo === 'bomba') {
    if (tavolo.tipo !== 'bomba') return { ok: true };
    // ...ma sopra un'altra bomba serve una bomba più alta.
    if (nuova.valore > tavolo.valore) return { ok: true };
    return { ok: false, motivo: 'Una bomba si batte solo con una bomba di valore più alto.' };
  }

  if (tavolo.tipo === 'bomba') {
    return {
      ok: false,
      motivo: 'Sul tavolo c\'è una bomba: puoi batterla solo con una bomba più alta.',
    };
  }

  // Stesso tipo e stesso numero di carte.
  if (nuova.tipo !== tavolo.tipo) {
    return {
      ok: false,
      motivo: `Sul tavolo c'è ${descriviTipo(tavolo)}: devi giocare lo stesso tipo di combinazione (oppure una bomba).`,
    };
  }
  if (nuova.numero !== tavolo.numero) {
    return {
      ok: false,
      motivo: `Sul tavolo c'è ${descriviTipo(tavolo)}: la tua scala deve avere lo stesso numero di carte.`,
    };
  }

  // Valore più alto. Carte uguali (anche identiche con 2 mazzi) NON battono.
  if (nuova.valore === tavolo.valore) {
    return {
      ok: false,
      motivo: tavolo.tipo === 'scala'
        ? 'La tua scala arriva alla stessa carta di quella sul tavolo: serve una carta più alta.'
        : 'La tua giocata ha lo stesso valore di quella sul tavolo: serve un valore più alto.',
    };
  }
  if (nuova.valore < tavolo.valore) {
    return { ok: false, motivo: 'La tua giocata è più bassa di quella sul tavolo.' };
  }
  return { ok: true };
}

/** Descrizione di una giocata per il registro, es. "coppia di 7". */
function descriviGiocata(comb, carte) {
  const v = ETICHETTE[comb.valore];
  switch (comb.tipo) {
    case 'singola': return nomeCarta(carte[0]);
    case 'coppia': return `coppia di ${v}`;
    case 'tris': return `tris di ${v}`;
    case 'scala': {
      const piuBassa = ETICHETTE[comb.valore - comb.numero + 1];
      return `scala da ${piuBassa} a ${v}`;
    }
    case 'bomba': return `BOMBA di ${v}!`;
    default: return '';
  }
}

module.exports = {
  SEMI,
  ETICHETTE,
  RANGO_J,
  RANGO_Q,
  RANGO_K,
  RANGO_A,
  RANGO_2,
  JOLLY_NERO,
  JOLLY_ROSSO,
  nuovaCarta,
  creaMazzi,
  carta,
  eJolly,
  e3Picche,
  nomeCarta,
  ordinaCarte,
  riconosciCombinazione,
  confrontaCombinazioni,
  descriviTipo,
  descriviGiocata,
};
