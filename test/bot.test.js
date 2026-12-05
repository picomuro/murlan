'use strict';
// Test delle scelte del bot.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../src/regole');
const { sceltaBot } = require('../src/bot');
const { Partita } = require('../src/partita');

const carte = (testo) => testo.split(' ').map((t) => R.carta(t));
const comb = (testo) => R.riconosciCombinazione(carte(testo));
// Scelta del bot tradotta in testo leggibile, es. "7♠ 7♥", oppure null
function scelta(mano, tavolo, serve3Picche = false) {
  const idScelti = sceltaBot(carte(mano), tavolo ? comb(tavolo) : null, serve3Picche);
  if (!idScelti) return null;
  return idScelti.map((id) => id.split('#')[0]).join(' ');
}

test('apre con la carta singola più bassa', () => {
  assert.equal(scelta('K♠ 5♥ 5♦ 9♣', null), '5♥');
});

test('alla prima giocata apre con il 3♠', () => {
  assert.equal(scelta('3♥ 3♠ 9♣', null, true), '3♠');
});

test('risponde con la singola più bassa che batte', () => {
  assert.equal(scelta('4♠ 9♥ K♦ JR', '8♣'), '9♥');
  assert.equal(scelta('4♠ 9♥ K♦ JR', '2♣'), 'JR');
  assert.equal(scelta('4♠ 9♥', 'JN'), null);
});

test('coppie e tris', () => {
  assert.equal(scelta('5♠ 5♥ 9♥ 9♦ 9♣', '6♣ 6♦'), '9♥ 9♦');
  assert.equal(scelta('5♠ 5♥ 9♥ 9♦ 9♣', '6♣ 6♦ 6♠'), '9♥ 9♦ 9♣');
  assert.equal(scelta('5♠ 5♥', '6♣ 6♦'), null);
});

test('scala della stessa lunghezza, la più bassa possibile', () => {
  assert.equal(scelta('4♠ 5♥ 6♦ 7♣ 8♠ 9♠ 10♥', '3♠ 4♥ 5♦ 6♣ 7♥'), '4♠ 5♥ 6♦ 7♣ 8♠');
  assert.equal(scelta('10♠ J♥ Q♦ K♣ A♠ 2♥', '9♠ 10♥ J♦ Q♣ K♥'), '10♠ J♥ Q♦ K♣ A♠');
  assert.equal(scelta('4♠ 5♥ 6♦ 8♣ 9♠', '3♠ 4♥ 5♦ 6♣ 7♥'), null);
});

test('non usa mai le bombe contro altre combinazioni', () => {
  assert.equal(scelta('7♠ 7♥ 7♦ 7♣', 'K♠'), null);
  assert.equal(scelta('7♠ 7♥ 7♦ 7♣', 'K♠ K♥'), null);
  // contro una coppia più bassa gioca una coppia, non la bomba
  assert.equal(scelta('7♠ 7♥ 7♦ 7♣', '5♠ 5♥'), '7♠ 7♥');
});

test('risponde a una bomba solo con una bomba più alta', () => {
  assert.equal(scelta('9♠ 9♥ 9♦ 9♣ JR', '8♠ 8♥ 8♦ 8♣'), '9♠ 9♥ 9♦ 9♣');
  assert.equal(scelta('5♠ 5♥ 5♦ 5♣ JR', '8♠ 8♥ 8♦ 8♣'), null);
});

test('una partita tra soli bot arriva sempre alla fine senza mosse non valide', () => {
  for (let prova = 0; prova < 200; prova++) {
    const n = 2 + (prova % 7); // da 2 a 8 giocatori
    const giocatori = Array.from({ length: n }, (_, i) => ({ id: `b${i}`, nome: `Bot${i}` }));
    const p = new Partita(giocatori);
    let mosse = 0;
    while (!p.finita) {
      const g = p.giocatoreDiTurno();
      const s = sceltaBot(g.mano, p.tavolo ? p.tavolo.combinazione : null, p.serve3Picche);
      const esito = s ? p.gioca(g.id, s) : p.passa(g.id);
      assert.equal(esito.ok, true, esito.errore);
      mosse++;
      assert.ok(mosse < 5000, 'la partita non finisce');
    }
    assert.equal(p.ordineArrivo.length, n);
  }
});
