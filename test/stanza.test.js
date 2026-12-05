'use strict';
// Test della stanza: host, bot, pausa per disconnessione, rientro.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Stanza } = require('../src/stanza');

function stanzaConDueUmani() {
  const s = new Stanza('PROVA');
  const anna = s.aggiungiUmano('Anna', 'sock-anna').giocatore;
  const bruno = s.aggiungiUmano('Bruno', 'sock-bruno').giocatore;
  return { s, anna, bruno };
}

test('chi crea la stanza è host; nomi doppi rifiutati; massimo 8', () => {
  const { s, anna } = stanzaConDueUmani();
  assert.equal(s.hostId, anna.id);
  assert.match(s.aggiungiUmano('anna', 'x').errore, /già usato/);
  for (let i = 0; i < 6; i++) assert.ok(s.aggiungiBot(anna.id).ok);
  assert.match(s.aggiungiBot(anna.id).errore, /piena/);
});

test('solo l\'host aggiunge/toglie bot e avvia', () => {
  const { s, anna, bruno } = stanzaConDueUmani();
  assert.match(s.aggiungiBot(bruno.id).errore, /host/);
  assert.ok(s.aggiungiBot(anna.id).ok);
  const bot = s.giocatori.find((g) => g.bot);
  assert.match(s.rimuoviBot(bruno.id, bot.id).errore, /host/);
  assert.ok(s.rimuoviBot(anna.id, bot.id).ok);
  assert.match(s.avvia(bruno.id).errore, /host/);
  assert.ok(s.avvia(anna.id).ok);
  s.fermaBot();
});

test('ognuno vede solo le proprie carte', () => {
  const { s, anna, bruno } = stanzaConDueUmani();
  s.avvia(anna.id);
  const vistaAnna = s.statoPer(anna.id);
  assert.equal(vistaAnna.mano.length, 27);
  const testo = JSON.stringify(vistaAnna);
  for (const c of s.partita.giocatori[1].mano) {
    assert.ok(!testo.includes(c.id), 'le carte di Bruno non devono comparire');
  }
  assert.equal(vistaAnna.giocatori.find((g) => g.id === bruno.id).numeroCarte, 27);
});

test('disconnessione in partita: pausa, poi rientro con lo stesso nome', () => {
  const { s, anna, bruno } = stanzaConDueUmani();
  s.avvia(anna.id);
  const manoPrima = [...s.partita.giocatori[1].mano];
  s.disconnetti('sock-bruno');
  assert.equal(s.inPausa(), true);
  const diTurno = s.partita.giocatoreDiTurno();
  assert.match(s.passa(diTurno.id).errore, /pausa/);
  // Uno sconosciuto non può entrare a partita in corso
  assert.match(s.aggiungiUmano('Carlo', 'sock-carlo').errore, /in corso/);
  // Bruno rientra con lo stesso nome (anche da un altro dispositivo)
  const rientro = s.aggiungiUmano('Bruno', 'sock-nuovo');
  assert.equal(rientro.giocatore.id, bruno.id);
  assert.equal(s.inPausa(), false);
  assert.deepEqual(s.partita.giocatori[1].mano, manoPrima);
});

test('l\'host passa a un altro umano se si disconnette', () => {
  const { s, bruno } = stanzaConDueUmani();
  s.disconnetti('sock-anna');
  assert.equal(s.hostId, bruno.id);
});

test('l\'host può sostituire un disconnesso con un bot', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { s, anna, bruno } = stanzaConDueUmani();
  s.avvia(anna.id);
  s.disconnetti('sock-bruno');
  assert.match(s.sostituisciConBot(bruno.id, bruno.id).errore, /host/);
  assert.ok(s.sostituisciConBot(anna.id, bruno.id).ok);
  assert.equal(s.inPausa(), false);
  assert.equal(s.trova(bruno.id).bot, true);
  s.fermaBot();
});

test('partita completa giocata dai bot fino al risultato', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = new Stanza('BOTS');
  const anna = s.aggiungiUmano('Anna', 'sock-anna').giocatore;
  s.aggiungiBot(anna.id);
  s.aggiungiBot(anna.id);
  // Anna diventa un bot per far finire la partita da sola.
  s.avvia(anna.id);
  s.disconnetti('sock-anna');
  // Nessun altro umano: la stanza resta in pausa (nessuno può sostituirla).
  assert.equal(s.inPausa(), true);
  s.trova(anna.id).bot = true; // simuliamo la sostituzione
  s.trova(anna.id).connesso = true;
  s.programmaBot();
  for (let i = 0; i < 3000 && s.partita; i++) t.mock.timers.tick(1000);
  assert.equal(s.partita, null, 'la partita è finita');
  assert.ok(s.risultato.vincitore);
  assert.ok(s.risultato.perdente);
  assert.equal(s.risultato.classifica.length, 3);
});
