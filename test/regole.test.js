'use strict';
// Test delle regole su carte e combinazioni.
// Si avviano con:  npm test

const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/regole');

// Comodità: carte('3♠ 3♥') -> array di carte
const carte = (testo) => testo.split(' ').map((t) => R.carta(t));
// Comodità: riconosce la combinazione da un testo
const comb = (testo) => R.riconosciCombinazione(carte(testo));
// Comodità: "a" batte "b"?
const batte = (a, b) => R.confrontaCombinazioni(comb(a), b ? comb(b) : null).ok;

test('mazzi: 1 mazzo = 54 carte, 2 mazzi = 108 carte, id tutti diversi', () => {
  const uno = R.creaMazzi(1);
  const due = R.creaMazzi(2);
  assert.equal(uno.length, 54);
  assert.equal(due.length, 108);
  assert.equal(new Set(due.map((c) => c.id)).size, 108);
  assert.equal(due.filter(R.eJolly).length, 4);
});

test('ordine dei valori: 3 < ... < A < 2 < jolly nero < jolly rosso', () => {
  const ordine = carte('3♠ 10♥ J♣ Q♦ K♠ A♥ 2♣ JN JR');
  for (let i = 1; i < ordine.length; i++) {
    assert.ok(ordine[i].rango > ordine[i - 1].rango, `${ordine[i].id} > ${ordine[i - 1].id}`);
  }
});

test('singola: qualsiasi carta, anche un jolly', () => {
  assert.equal(comb('7♥').tipo, 'singola');
  assert.equal(comb('JR').tipo, 'singola');
});

test('coppia, tris e bomba (poker)', () => {
  assert.deepEqual(comb('8♠ 8♥'), { tipo: 'coppia', numero: 2, valore: 8 });
  assert.deepEqual(comb('K♠ K♥ K♦'), { tipo: 'tris', numero: 3, valore: 13 });
  assert.deepEqual(comb('2♠ 2♥ 2♦ 2♣'), { tipo: 'bomba', numero: 4, valore: 15 });
});

test('combinazioni non valide', () => {
  assert.ok(comb('8♠ 9♥').errore, 'coppia di valori diversi');
  assert.ok(comb('8♠ 8♥ 9♦').errore, 'tris di valori diversi');
  assert.ok(comb('5♠ 6♥ 7♦ 8♣').errore, 'scala di 4 carte');
  assert.ok(R.riconosciCombinazione([]).errore, 'nessuna carta');
  // 5 carte uguali (possibile con 2 mazzi): non è una bomba
  const cinque = [R.carta('9♠'), R.carta('9♥'), R.carta('9♦'), R.carta('9♣'), R.carta('9♠', 1)];
  assert.ok(R.riconosciCombinazione(cinque).errore);
});

test('i jolly si giocano solo da soli', () => {
  assert.match(comb('JN JR').errore, /jolly/i);
  assert.match(comb('JR JR').errore, /jolly/i);
  assert.match(comb('9♠ 10♥ J♦ Q♣ JN').errore, /jolly/i);
});

test('scala: almeno 5 carte consecutive, semi qualsiasi', () => {
  assert.deepEqual(comb('3♠ 4♥ 5♦ 6♣ 7♠'), { tipo: 'scala', numero: 5, valore: 7 });
  // l'ordine in cui si selezionano le carte non conta
  assert.deepEqual(comb('7♠ 3♠ 5♦ 4♥ 6♣'), { tipo: 'scala', numero: 5, valore: 7 });
  assert.equal(comb('8♠ 9♥ 10♦ J♣ Q♠ K♠ A♥').numero, 7);
});

test('scala: il 2 sta solo dopo l\'asso, niente giro', () => {
  assert.deepEqual(comb('J♠ Q♥ K♦ A♣ 2♠'), { tipo: 'scala', numero: 5, valore: 15 });
  assert.ok(comb('K♠ A♥ 2♦ 3♣ 4♠').errore, 'K-A-2-3-4 non è valida');
  assert.ok(comb('A♠ 2♥ 3♦ 4♣ 5♠').errore, 'A-2-3-4-5 non è valida');
  // scala più lunga possibile: dal 3 al 2 (13 carte)
  assert.equal(comb('3♠ 4♠ 5♠ 6♠ 7♠ 8♠ 9♠ 10♠ J♠ Q♠ K♠ A♠ 2♠').numero, 13);
});

test('scala: niente buchi e niente doppioni', () => {
  assert.ok(comb('3♠ 4♥ 5♦ 6♣ 8♠').errore);
  assert.ok(comb('3♠ 4♥ 5♦ 6♣ 6♠ 7♠').errore);
});

test('confronto: tavolo vuoto accetta tutto', () => {
  assert.ok(batte('3♠', null));
  assert.ok(batte('3♠ 4♥ 5♦ 6♣ 7♠', null));
  assert.ok(batte('5♠ 5♥ 5♦ 5♣', null));
});

test('confronto: stesso tipo, valore più alto', () => {
  assert.ok(batte('9♠', '8♥'));
  assert.ok(!batte('8♠', '9♥'));
  assert.ok(batte('2♠', 'A♥'));
  assert.ok(batte('JN', '2♥'));
  assert.ok(batte('JR', 'JN'));
  assert.ok(!batte('JN', 'JR'));
  assert.ok(batte('K♠ K♥', 'Q♦ Q♣'));
  assert.ok(batte('4♠ 4♥ 4♦', '3♠ 3♥ 3♦'));
});

test('confronto: tipo diverso non vale', () => {
  assert.ok(!batte('K♠ K♥', '3♦'));
  assert.ok(!batte('A♠', '3♦ 3♣'));
  assert.ok(!batte('9♠ 9♥ 9♦', '3♦ 3♣'));
});

test('confronto: scale della stessa lunghezza con carta più alta maggiore', () => {
  assert.ok(batte('4♠ 5♥ 6♦ 7♣ 8♠', '3♠ 4♥ 5♦ 6♣ 7♠'));
  assert.ok(!batte('3♥ 4♠ 5♣ 6♦ 7♥', '3♠ 4♥ 5♦ 6♣ 7♠'), 'stessa carta alta');
  assert.ok(!batte('4♠ 5♥ 6♦ 7♣ 8♠ 9♠', '3♠ 4♥ 5♦ 6♣ 7♠'), 'lunghezza diversa');
  assert.ok(batte('10♠ J♥ Q♦ K♣ A♠ 2♠', '9♠ 10♥ J♦ Q♣ K♠ A♠'));
});

test('bomba: batte qualsiasi combinazione, ma solo una bomba più alta batte una bomba', () => {
  assert.ok(batte('3♠ 3♥ 3♦ 3♣', 'JR'));
  assert.ok(batte('3♠ 3♥ 3♦ 3♣', '2♠ 2♥'));
  assert.ok(batte('3♠ 3♥ 3♦ 3♣', 'A♠ A♥ A♦'));
  assert.ok(batte('3♠ 3♥ 3♦ 3♣', '10♠ J♥ Q♦ K♣ A♠ 2♠'));
  assert.ok(batte('4♠ 4♥ 4♦ 4♣', '3♠ 3♥ 3♦ 3♣'));
  assert.ok(!batte('3♠ 3♥ 3♦ 3♣', '4♠ 4♥ 4♦ 4♣'));
  assert.ok(!batte('JR', '3♠ 3♥ 3♦ 3♣'), 'un jolly non batte una bomba');
  assert.ok(!batte('2♠ 2♥', '3♠ 3♥ 3♦ 3♣'));
});

test('due mazzi: una carta identica NON batte quella sul tavolo', () => {
  const tavolo = R.riconosciCombinazione([R.carta('K♥', 0)]);
  const uguale = R.riconosciCombinazione([R.carta('K♥', 1)]);
  assert.equal(R.confrontaCombinazioni(uguale, tavolo).ok, false);

  const jollyR0 = R.riconosciCombinazione([R.carta('JR', 0)]);
  const jollyR1 = R.riconosciCombinazione([R.carta('JR', 1)]);
  assert.equal(R.confrontaCombinazioni(jollyR1, jollyR0).ok, false);

  // due bombe uguali (8 carte uguali con 2 mazzi): la seconda non batte la prima
  const b0 = R.riconosciCombinazione(['7♠', '7♥', '7♦', '7♣'].map((t) => R.carta(t, 0)));
  const b1 = R.riconosciCombinazione(['7♠', '7♥', '7♦', '7♣'].map((t) => R.carta(t, 1)));
  assert.equal(R.confrontaCombinazioni(b1, b0).ok, false);
});

test('i messaggi di errore spiegano il motivo', () => {
  const r = R.confrontaCombinazioni(comb('K♠ K♥'), comb('3♦'));
  assert.equal(r.ok, false);
  assert.match(r.motivo, /carta singola/);
});

test('descrizione delle giocate', () => {
  assert.equal(R.descriviGiocata(comb('7♠ 7♥'), carte('7♠ 7♥')), 'coppia di 7');
  assert.equal(R.descriviGiocata(comb('J♠ Q♥ K♦ A♣ 2♠'), carte('J♠ Q♥ K♦ A♣ 2♠')), 'scala da J a 2');
  assert.equal(R.descriviGiocata(comb('JR'), carte('JR')), 'Jolly rosso');
});
