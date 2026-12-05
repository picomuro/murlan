'use strict';
// Test dello svolgimento di una partita: turni, giri, fine partita, scambio.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/regole');
const { Partita, distribuisci, numeroMazziPer } = require('../src/partita');

const carte = (testo) => testo.split(' ').map((t) => R.carta(t));
// id delle carte a partire dal testo, es. ids('7♠ 7♥') -> ['7♠#0', '7♥#0']
const ids = (testo) => carte(testo).map((c) => c.id);

/** Crea una partita con mani decise da noi. giocatori: A, B, C, ... */
function partitaDiProva(mani, precedente = null) {
  const giocatori = mani.map((_, i) => ({ id: 'ABCDEFGH'[i], nome: 'ABCDEFGH'[i] }));
  return new Partita(giocatori, { mani: mani.map(carte), precedente });
}

test('distribuzione: tutte le carte, le avanzate ai primi posti', () => {
  const mani4 = distribuisci(R.creaMazzi(1), 4);
  assert.deepEqual(mani4.map((m) => m.length), [14, 14, 13, 13]);
  const mani5 = distribuisci(R.creaMazzi(2), 5);
  assert.deepEqual(mani5.map((m) => m.length), [22, 22, 22, 21, 21]);
  // 108 = 8*13 + 4 -> i primi 4 giocatori hanno 14 carte
  const mani8 = distribuisci(R.creaMazzi(2), 8);
  assert.deepEqual(mani8.map((m) => m.length), [14, 14, 14, 14, 13, 13, 13, 13]);
});

test('numero di mazzi: 1 fino a 4 giocatori, 2 da 5 a 8', () => {
  assert.equal(numeroMazziPer(2), 1);
  assert.equal(numeroMazziPer(4), 1);
  assert.equal(numeroMazziPer(5), 2);
  assert.equal(numeroMazziPer(8), 2);
});

test('partita vera mescolata: ognuno ha le sue carte e inizia chi ha il 3♠', () => {
  const giocatori = [1, 2, 3, 4, 5].map((n) => ({ id: `g${n}`, nome: `G${n}` }));
  const p = new Partita(giocatori);
  const totale = p.giocatori.reduce((s, g) => s + g.mano.length, 0);
  assert.equal(totale, 108);
  const primoCon3 = p.giocatori.findIndex((g) => g.mano.some(R.e3Picche));
  assert.equal(p.turno, primoCon3);
  assert.equal(p.serve3Picche, true);
});

test('la prima giocata deve contenere il 3♠', () => {
  const p = partitaDiProva(['4♠ 3♥', '3♠ 3♦ 9♣', 'K♠ K♥']);
  assert.equal(p.turno, 1, 'inizia B che ha il 3♠');
  assert.match(p.gioca('B', ids('9♣')).errore, /3 di picche/);
  // va bene anche dentro una combinazione
  assert.equal(p.gioca('B', ids('3♠ 3♦')).ok, true);
  assert.equal(p.serve3Picche, false);
});

test('non si gioca fuori turno né carte che non si hanno', () => {
  const p = partitaDiProva(['3♠ 5♥', '4♠ 6♦', '7♠ 8♥']);
  assert.match(p.gioca('B', ids('4♠')).errore, /turno/);
  assert.match(p.gioca('A', ids('K♠')).errore, /non è nella tua mano/);
  assert.match(p.passa('A').errore, /non puoi passare/, 'chi apre non può passare');
});

test('giro: chi passa può rientrare; quando tutti passano vince l\'ultimo che ha giocato', () => {
  const p = partitaDiProva(['3♠ 5♥ 9♠', '4♠ 6♦ 10♣', '7♠ 8♥ J♦']);
  assert.ok(p.gioca('A', ids('3♠')).ok);   // A: 3
  assert.ok(p.passa('B').ok);              // B passa
  assert.ok(p.gioca('C', ids('7♠')).ok);   // C: 7
  assert.ok(p.gioca('A', ids('9♠')).ok);   // A: 9
  assert.ok(p.gioca('B', ids('10♣')).ok);  // B rientra: 10
  assert.ok(p.passa('C').ok);
  assert.ok(p.passa('A').ok);
  // tutti gli altri hanno passato: B vince il giro e apre
  assert.equal(p.tavolo, null);
  assert.equal(p.giocatoreDiTurno().id, 'B');
});

test('se chi vince il giro ha finito le carte, apre il successivo ancora in gioco', () => {
  const p = partitaDiProva(['3♠ 5♥', 'K♠ 4♦', '7♠ 8♥', '9♠ 10♦']);
  assert.ok(p.gioca('A', ids('3♠')).ok);
  assert.ok(p.gioca('B', ids('K♠')).ok);
  assert.ok(p.passa('C').ok);
  assert.ok(p.passa('D').ok);
  assert.ok(p.passa('A').ok);              // B vince il giro e apre
  assert.ok(p.gioca('B', ids('4♦')).ok);   // B finisce le carte: vincitore
  assert.equal(p.giocatori[1].finito, true);
  assert.equal(p.giocatoreDiTurno().id, 'C');
  assert.ok(p.passa('C').ok);
  assert.ok(p.passa('D').ok);
  assert.ok(p.passa('A').ok);
  // B ha vinto il giro ma è fuori: apre C, il successivo ancora in gioco
  assert.equal(p.tavolo, null);
  assert.equal(p.giocatoreDiTurno().id, 'C');
});

test('i giocatori che hanno finito vengono saltati nei turni', () => {
  const p = partitaDiProva(['3♠', '4♠ 5♠', '6♠ 7♠']);
  assert.ok(p.gioca('A', ids('3♠')).ok);  // A finisce
  assert.equal(p.giocatoreDiTurno().id, 'B');
  assert.ok(p.gioca('B', ids('4♠')).ok);
  assert.equal(p.giocatoreDiTurno().id, 'C');
  assert.ok(p.gioca('C', ids('6♠')).ok);
  assert.equal(p.giocatoreDiTurno().id, 'B', 'A è saltato');
});

test('fine partita: primo che finisce = vincitore, ultimo con carte = perdente', () => {
  const p = partitaDiProva(['3♠', '4♠ 5♠', '6♠ 7♠']);
  assert.ok(p.gioca('A', ids('3♠')).ok);  // A vincitore
  assert.ok(p.gioca('B', ids('4♠')).ok);
  assert.ok(p.gioca('C', ids('6♠')).ok);
  assert.ok(p.passa('B').ok);              // C vince il giro
  assert.equal(p.giocatoreDiTurno().id, 'C');
  assert.ok(p.gioca('C', ids('7♠')).ok);  // C finisce: resta solo B
  assert.equal(p.finita, true);
  assert.equal(p.vincitore().id, 'A');
  assert.equal(p.giocatori[p.perdente].id, 'B');
  assert.deepEqual(p.ordineArrivo, [0, 2, 1]);
  assert.match(p.gioca('B', ids('5♠')).errore, /finita/);
});

test('partita in 2 giocatori', () => {
  const p = partitaDiProva(['3♠ 9♥', '4♠ 5♠']);
  assert.ok(p.gioca('A', ids('3♠')).ok);
  assert.ok(p.gioca('B', ids('4♠')).ok);
  assert.ok(p.passa('A').ok);             // B vince subito il giro
  assert.equal(p.giocatoreDiTurno().id, 'B');
  assert.ok(p.gioca('B', ids('5♠')).ok);
  assert.equal(p.finita, true);
  assert.equal(p.vincitore().id, 'B');
});

test('poker sopra una singola, poi solo poker più alto', () => {
  const p = partitaDiProva([
    '3♠ 4♥',
    '6♠ 6♥ 6♦ 6♣ 8♠',
    '7♠ 7♥ 7♦ 7♣ 2♥',
  ]);
  assert.ok(p.gioca('A', ids('3♠')).ok);
  assert.ok(p.gioca('B', ids('6♠ 6♥ 6♦ 6♣')).ok);
  assert.match(p.gioca('C', ids('2♥')).errore, /poker/);
  assert.ok(p.gioca('C', ids('7♠ 7♥ 7♦ 7♣')).ok);
});

test('partite successive: scambio (perdente dà la più alta, vincitore la più bassa) e inizia il perdente', () => {
  const p = partitaDiProva(
    ['5♠ 9♥ K♣', '3♠ 4♥ 2♦', '6♠ 7♥ JR'],
    { vincitoreId: 'A', perdenteId: 'C' }
  );
  // A (vincitore) dà 5♠, C (perdente) dà JR
  assert.deepEqual(p.giocatori[0].mano.map(R.nomeCarta), ['9♥', 'K♣', 'Jolly rosso']);
  assert.deepEqual(p.giocatori[2].mano.map(R.nomeCarta), ['5♠', '6♠', '7♥']);
  assert.equal(p.giocatoreDiTurno().id, 'C');
  assert.equal(p.serve3Picche, false, 'il perdente apre con quello che vuole');
  assert.ok(p.scambio);
});

test('partite successive: se vincitore o perdente non ci sono più, niente scambio e inizia il 3♠', () => {
  const p = partitaDiProva(['5♠ 9♥', '3♠ 4♥', '6♠ JR'], { vincitoreId: 'A', perdenteId: 'Z' });
  assert.equal(p.scambio, null);
  assert.equal(p.giocatoreDiTurno().id, 'B');
  assert.equal(p.serve3Picche, true);
});
