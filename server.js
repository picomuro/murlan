'use strict';
/*
 * ============================================================
 *  SERVER: Express (pagine web) + Socket.io (tempo reale)
 * ============================================================
 * - Express serve i file della cartella "public" (HTML, CSS, JS del gioco).
 * - Socket.io tiene aperta una connessione con ogni browser: i giocatori
 *   inviano le loro mosse e il server risponde con lo stato aggiornato.
 * - Tutte le regole sono controllate qui sul server (src/...): il browser
 *   riceve solo le proprie carte e non può barare.
 */

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Stanza } = require('./src/stanza');

// Render (e altri servizi) indicano la porta con la variabile d'ambiente PORT.
// In locale, se PORT non c'è, usiamo la 3000.
const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// Pagina di controllo: Render può usarla per verificare che il server sia vivo.
app.get('/health', (req, res) => res.send('ok'));

// ------------------------------------------------------------
//  Elenco delle stanze (in memoria: si azzera se il server riparte)
// ------------------------------------------------------------
const stanze = new Map(); // codice -> Stanza

/** Crea un codice di 4 lettere non ancora usato (senza I e O, che si confondono). */
function nuovoCodice() {
  const lettere = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let codice;
  do {
    codice = Array.from({ length: 4 }, () => lettere[Math.floor(Math.random() * lettere.length)]).join('');
  } while (stanze.has(codice));
  return codice;
}

/** Invia a ogni umano connesso lo stato della stanza visto "dai suoi occhi". */
function inviaStato(stanza) {
  for (const g of stanza.giocatori) {
    if (!g.bot && g.connesso && g.socketId) {
      io.to(g.socketId).emit('stato', stanza.statoPer(g.id));
    }
  }
}

/** Elimina la stanza se è nella sala d'attesa e non ci sono più umani. */
function pulisciStanza(stanza) {
  if (!stanza.partita && !stanza.haUmaniConnessi()) {
    stanza.fermaBot();
    stanze.delete(stanza.codice);
    console.log(`Stanza ${stanza.codice} chiusa.`);
  }
}

// ------------------------------------------------------------
//  Connessioni dei giocatori
// ------------------------------------------------------------
io.on('connection', (socket) => {
  // Risponde al browser (se ha chiesto una risposta).
  const rispondi = (cb, dati) => { if (typeof cb === 'function') cb(dati); };

  // Trova la stanza e il giocatore legati a questo socket.
  function contesto() {
    const stanza = stanze.get(socket.data.codice);
    const giocatore = stanza && stanza.giocatori.find((g) => g.socketId === socket.id);
    return { stanza, giocatore };
  }

  // Se il socket era già in un'altra stanza, prima la lascia.
  function lasciaStanzaAttuale() {
    const stanza = stanze.get(socket.data.codice);
    if (stanza) {
      stanza.disconnetti(socket.id);
      pulisciStanza(stanza);
    }
    socket.data.codice = null;
  }

  // Dopo essere entrato in una stanza: memorizza il codice e risponde.
  function entrato(stanza, giocatore, cb) {
    socket.data.codice = stanza.codice;
    rispondi(cb, { ok: true, codice: stanza.codice, token: giocatore.token, nome: giocatore.nome });
    inviaStato(stanza);
  }

  // Esegue un'azione su stanza/giocatore di questo socket e risponde con l'esito.
  function azione(cb, fn) {
    const { stanza, giocatore } = contesto();
    if (!stanza || !giocatore) return rispondi(cb, { ok: false, errore: 'Non sei in una stanza.' });
    const esito = fn(stanza, giocatore) || {};
    rispondi(cb, esito.errore ? { ok: false, errore: esito.errore } : { ok: true });
  }

  // --- Creare una stanza ---
  socket.on('creaStanza', (dati, cb) => {
    lasciaStanzaAttuale();
    const codice = nuovoCodice();
    const stanza = new Stanza(codice, () => inviaStato(stanza));
    const esito = stanza.aggiungiUmano(dati && dati.nome, socket.id);
    if (esito.errore) return rispondi(cb, { ok: false, errore: esito.errore });
    stanze.set(codice, stanza);
    console.log(`Stanza ${codice} creata.`);
    entrato(stanza, esito.giocatore, cb);
  });

  // --- Entrare in una stanza con codice e nome ---
  socket.on('entraStanza', (dati, cb) => {
    const codice = String((dati && dati.codice) || '').trim().toUpperCase();
    const stanza = stanze.get(codice);
    if (!stanza) return rispondi(cb, { ok: false, errore: 'Stanza non trovata: controlla il codice.' });
    if (socket.data.codice !== codice) lasciaStanzaAttuale();
    const esito = stanza.aggiungiUmano(dati.nome, socket.id);
    if (esito.errore) return rispondi(cb, { ok: false, errore: esito.errore });
    entrato(stanza, esito.giocatore, cb);
  });

  // --- Rientrare automaticamente (pagina ricaricata, connessione persa) ---
  socket.on('riprendi', (dati, cb) => {
    const codice = String((dati && dati.codice) || '').trim().toUpperCase();
    const stanza = stanze.get(codice);
    if (!stanza) return rispondi(cb, { ok: false, errore: 'La stanza non esiste più.' });
    if (socket.data.codice !== codice) lasciaStanzaAttuale();
    const esito = stanza.riprendi(dati.token, socket.id);
    if (esito.errore) return rispondi(cb, { ok: false, errore: esito.errore });
    // Se lo stesso giocatore era aperto in un'altra finestra, la avvisiamo.
    if (esito.vecchioSocketId && esito.vecchioSocketId !== socket.id) {
      io.to(esito.vecchioSocketId).emit('sostituito');
    }
    entrato(stanza, esito.giocatore, cb);
  });

  // --- Azioni nella stanza ---
  socket.on('aggiungiBot', (_, cb) => azione(cb, (s, g) => s.aggiungiBot(g.id)));
  socket.on('rimuoviBot', (dati, cb) => azione(cb, (s, g) => s.rimuoviBot(g.id, dati && dati.id)));
  socket.on('avvia', (_, cb) => azione(cb, (s, g) => s.avvia(g.id)));
  socket.on('sostituisciConBot', (dati, cb) => azione(cb, (s, g) => s.sostituisciConBot(g.id, dati && dati.id)));
  socket.on('gioca', (dati, cb) => azione(cb, (s, g) => s.gioca(g.id, dati && dati.carte)));
  socket.on('passa', (_, cb) => azione(cb, (s, g) => s.passa(g.id)));

  socket.on('esci', (_, cb) => {
    azione(cb, (s, g) => s.esci(g.id));
    // Se è davvero uscito, il socket non è più legato alla stanza.
    const { stanza, giocatore } = contesto();
    if (stanza && !giocatore) {
      socket.data.codice = null;
      pulisciStanza(stanza);
    }
  });

  // --- Disconnessione (pagina chiusa, rete persa...) ---
  socket.on('disconnect', () => {
    const stanza = stanze.get(socket.data.codice);
    if (!stanza) return;
    stanza.disconnetti(socket.id);
    pulisciStanza(stanza);
  });
});

server.listen(PORT, () => {
  console.log(`Murlan in ascolto su http://localhost:${PORT}`);
});
