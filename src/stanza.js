'use strict';
/*
 * ============================================================
 *  STANZA: giocatori, host, bot, pause e riconnessioni
 * ============================================================
 * Una stanza è il "tavolo" a cui si siedono i giocatori. Contiene:
 *  - l'elenco dei giocatori (umani e bot) in ordine di posto
 *  - l'host (chi può aggiungere/togliere bot e avviare)
 *  - la partita in corso (oggetto Partita) oppure null se si è in attesa
 *  - il risultato dell'ultima partita (per lo scambio di carte)
 *
 * La stanza non conosce Socket.io: quando qualcosa cambia chiama la
 * funzione "onCambio" e sarà il server a inviare lo stato a tutti.
 */

const crypto = require('crypto');
const R = require('./regole');
const { Partita } = require('./partita');
const { sceltaBot } = require('./bot');

const MAX_GIOCATORI = 8;
const PAUSA_BOT_MS = 1000; // attesa prima di ogni mossa dei bot
const LUNGHEZZA_MAX_NOME = 16;
const NOMI_BOT = ['Arta', 'Besa', 'Drin', 'Ilir', 'Jeta', 'Luan', 'Mira', 'Teuta'];

/** Genera un identificativo casuale difficile da indovinare. */
function nuovoId() {
  return crypto.randomBytes(12).toString('hex');
}

/** Ripulisce il nome scritto dall'utente. Restituisce '' se non va bene. */
function pulisciNome(nome) {
  if (typeof nome !== 'string') return '';
  const pulito = nome.replace(/\s+/g, ' ').trim();
  if (pulito.length === 0 || pulito.length > LUNGHEZZA_MAX_NOME) return '';
  return pulito;
}

class Stanza {
  constructor(codice, onCambio) {
    this.codice = codice;
    this.onCambio = onCambio || (() => {});
    // Ogni giocatore: { id, token, nome, bot, connesso, socketId }
    //  - id:    identificativo pubblico (lo vedono tutti)
    //  - token: "chiave segreta" che solo quel giocatore conosce, per rientrare
    this.giocatori = [];
    this.hostId = null;
    this.partita = null;
    this.precedente = null; // { vincitoreId, perdenteId } dell'ultima partita
    this.risultato = null;  // { vincitore, perdente, classifica } da mostrare
    this.log = [];          // ultimi avvenimenti, da mostrare a tutti
    this.timerBot = null;
  }

  // ----------------------------------------------------------
  //  Utilità
  // ----------------------------------------------------------

  registra(messaggio) {
    this.log.push(messaggio);
    if (this.log.length > 60) this.log.shift();
  }

  trova(id) {
    return this.giocatori.find((g) => g.id === id);
  }

  eHost(id) {
    return id === this.hostId;
  }

  /** C'è ancora almeno un umano connesso? */
  haUmaniConnessi() {
    return this.giocatori.some((g) => !g.bot && g.connesso);
  }

  /** La partita è in pausa se un giocatore umano è disconnesso. */
  inPausa() {
    return !!this.partita && this.giocatori.some((g) => !g.bot && !g.connesso);
  }

  /** Se l'host non è più un umano connesso, passa il ruolo al primo umano connesso. */
  assegnaHost() {
    const host = this.trova(this.hostId);
    if (host && !host.bot && host.connesso) return;
    const nuovo = this.giocatori.find((g) => !g.bot && g.connesso);
    if (nuovo) {
      this.hostId = nuovo.id;
      this.registra(`${nuovo.nome} ora è l'host della stanza.`);
    }
  }

  // ----------------------------------------------------------
  //  Entrata, uscita, disconnessione
  // ----------------------------------------------------------

  /**
   * Un umano entra con un nome.
   *  - in attesa: entra come nuovo giocatore (se il nome è libero)
   *  - partita in corso: può solo riprendere il posto di un giocatore
   *    disconnesso con lo stesso nome
   */
  aggiungiUmano(nomeScritto, socketId) {
    const nome = pulisciNome(nomeScritto);
    if (!nome) return { errore: `Scrivi un nome (massimo ${LUNGHEZZA_MAX_NOME} caratteri).` };

    const stesso = this.giocatori.find((g) => g.nome.toLowerCase() === nome.toLowerCase());

    if (this.partita) {
      if (stesso && !stesso.bot && !stesso.connesso) {
        stesso.token = nuovoId(); // nuova chiave per questo dispositivo
        this.riconnetti(stesso, socketId);
        return { giocatore: stesso };
      }
      if (stesso && !stesso.bot) {
        return { errore: 'C\'è già un giocatore connesso con questo nome.' };
      }
      return {
        errore: 'La partita è già in corso: puoi entrare solo con il nome di un giocatore disconnesso.',
      };
    }

    if (stesso) return { errore: 'Questo nome è già usato nella stanza: scegline un altro.' };
    if (this.giocatori.length >= MAX_GIOCATORI) {
      return { errore: `La stanza è piena (massimo ${MAX_GIOCATORI} giocatori).` };
    }

    const giocatore = { id: nuovoId(), token: nuovoId(), nome, bot: false, connesso: true, socketId };
    this.giocatori.push(giocatore);
    if (!this.hostId) this.hostId = giocatore.id;
    this.registra(`${nome} è entrato nella stanza.`);
    this.assegnaHost();
    this.onCambio();
    return { giocatore };
  }

  /**
   * Rientro automatico con il token salvato nel browser
   * (es. dopo aver ricaricato la pagina o perso la connessione).
   */
  riprendi(token, socketId) {
    const g = token ? this.giocatori.find((x) => !x.bot && x.token === token) : null;
    if (!g) return { errore: 'Non risulti più in questa stanza.' };
    const vecchioSocketId = g.connesso ? g.socketId : null;
    this.riconnetti(g, socketId);
    return { giocatore: g, vecchioSocketId };
  }

  riconnetti(g, socketId) {
    const eraDisconnesso = !g.connesso;
    g.connesso = true;
    g.socketId = socketId;
    if (eraDisconnesso) {
      this.registra(`${g.nome} è rientrato.`);
      if (this.partita && !this.inPausa()) this.registra('Tutti presenti: la partita riprende!');
    }
    this.assegnaHost();
    this.programmaBot();
    this.onCambio();
  }

  /** Chiamata dal server quando un socket si disconnette. */
  disconnetti(socketId) {
    const g = this.giocatori.find((x) => x.socketId === socketId);
    if (!g) return;
    if (this.partita) {
      // Durante la partita il posto e le carte restano: la partita va in pausa.
      g.connesso = false;
      g.socketId = null;
      this.registra(`${g.nome} si è disconnesso: partita in pausa finché non rientra.`);
      this.fermaBot();
    } else {
      // Nella sala d'attesa il giocatore viene semplicemente tolto.
      this.giocatori = this.giocatori.filter((x) => x !== g);
      this.registra(`${g.nome} ha lasciato la stanza.`);
    }
    this.assegnaHost();
    this.onCambio();
  }

  /** Uscita volontaria (solo dalla sala d'attesa). */
  esci(id) {
    if (this.partita) return { errore: 'Non puoi uscire durante una partita.' };
    const g = this.trova(id);
    if (!g) return { errore: 'Non sei in questa stanza.' };
    this.giocatori = this.giocatori.filter((x) => x !== g);
    this.registra(`${g.nome} ha lasciato la stanza.`);
    this.assegnaHost();
    this.onCambio();
    return { ok: true };
  }

  // ----------------------------------------------------------
  //  Azioni dell'host
  // ----------------------------------------------------------

  controllaHostInAttesa(richiedenteId) {
    if (!this.eHost(richiedenteId)) return 'Solo l\'host può farlo.';
    if (this.partita) return 'C\'è una partita in corso.';
    return null;
  }

  aggiungiBot(richiedenteId) {
    const errore = this.controllaHostInAttesa(richiedenteId);
    if (errore) return { errore };
    if (this.giocatori.length >= MAX_GIOCATORI) {
      return { errore: `La stanza è piena (massimo ${MAX_GIOCATORI} giocatori).` };
    }
    const usati = new Set(this.giocatori.map((g) => g.nome.toLowerCase()));
    let nome = NOMI_BOT.map((n) => `Bot ${n}`).find((n) => !usati.has(n.toLowerCase()));
    for (let k = 1; !nome; k++) if (!usati.has(`bot ${k}`)) nome = `Bot ${k}`;

    this.giocatori.push({ id: nuovoId(), token: null, nome, bot: true, connesso: true, socketId: null });
    this.registra(`${nome} si è seduto al tavolo.`);
    this.onCambio();
    return { ok: true };
  }

  rimuoviBot(richiedenteId, botId) {
    const errore = this.controllaHostInAttesa(richiedenteId);
    if (errore) return { errore };
    const bot = this.trova(botId);
    if (!bot || !bot.bot) return { errore: 'Bot non trovato.' };
    this.giocatori = this.giocatori.filter((g) => g !== bot);
    this.registra(`${bot.nome} è stato tolto dal tavolo.`);
    this.onCambio();
    return { ok: true };
  }

  avvia(richiedenteId) {
    const errore = this.controllaHostInAttesa(richiedenteId);
    if (errore) return { errore };
    if (this.giocatori.length < 2) {
      return { errore: 'Servono almeno 2 giocatori (aggiungi un bot o aspetta un amico).' };
    }
    this.risultato = null;
    this.registra(`——— Nuova partita con ${this.giocatori.length} giocatori ———`);
    this.partita = new Partita(
      this.giocatori.map((g) => ({ id: g.id, nome: g.nome })),
      { precedente: this.precedente, onEvento: (msg) => this.registra(msg) }
    );
    if (this.precedente && !this.partita.scambio) {
      this.registra('Il vincitore o il perdente della partita precedente non c\'è più: niente scambio.');
    }
    this.programmaBot();
    this.onCambio();
    return { ok: true };
  }

  /** L'host fa prendere a un bot il posto (e le carte) di un giocatore disconnesso. */
  sostituisciConBot(richiedenteId, id) {
    if (!this.eHost(richiedenteId)) return { errore: 'Solo l\'host può farlo.' };
    if (!this.partita) return { errore: 'Non c\'è una partita in corso.' };
    const g = this.trova(id);
    if (!g || g.bot || g.connesso) return { errore: 'Si possono sostituire solo i giocatori disconnessi.' };

    const vecchioNome = g.nome;
    g.bot = true;
    g.connesso = true;
    g.token = null;
    g.socketId = null;
    g.nome = `${vecchioNome} (bot)`;
    // Aggiorniamo il nome anche dentro la partita (per i messaggi).
    const nellaPartita = this.partita.giocatori.find((x) => x.id === id);
    if (nellaPartita) nellaPartita.nome = g.nome;

    this.registra(`Un bot ha preso il posto di ${vecchioNome}.`);
    if (!this.inPausa()) this.registra('Tutti presenti: la partita riprende!');
    this.programmaBot();
    this.onCambio();
    return { ok: true };
  }

  // ----------------------------------------------------------
  //  Mosse di gioco
  // ----------------------------------------------------------

  controllaPartita() {
    if (!this.partita) return 'Non c\'è una partita in corso.';
    if (this.inPausa()) return 'Partita in pausa: aspettiamo che rientrino i giocatori disconnessi.';
    return null;
  }

  gioca(id, idCarte) {
    const errore = this.controllaPartita();
    if (errore) return { ok: false, errore };
    const esito = this.partita.gioca(id, idCarte);
    if (esito.ok) this.dopoMossa();
    return esito;
  }

  passa(id) {
    const errore = this.controllaPartita();
    if (errore) return { ok: false, errore };
    const esito = this.partita.passa(id);
    if (esito.ok) this.dopoMossa();
    return esito;
  }

  dopoMossa() {
    if (this.partita.finita) this.concludiPartita();
    else this.programmaBot();
    this.onCambio();
  }

  concludiPartita() {
    const p = this.partita;
    const vincitore = p.vincitore();
    const perdente = p.giocatori[p.perdente];
    this.risultato = {
      vincitore: vincitore.nome,
      perdente: perdente.nome,
      classifica: p.ordineArrivo.map((i) => p.giocatori[i].nome),
    };
    this.precedente = { vincitoreId: vincitore.id, perdenteId: perdente.id };
    this.partita = null;
    this.fermaBot();
    // Chi non è connesso a fine partita lascia la stanza.
    this.giocatori = this.giocatori.filter((g) => g.bot || g.connesso);
    this.assegnaHost();
    this.registra('Partita finita! L\'host può avviarne un\'altra.');
  }

  // ----------------------------------------------------------
  //  Bot
  // ----------------------------------------------------------

  fermaBot() {
    if (this.timerBot) clearTimeout(this.timerBot);
    this.timerBot = null;
  }

  /** Se tocca a un bot, programma la sua mossa tra circa 1 secondo. */
  programmaBot() {
    this.fermaBot();
    if (!this.partita || this.partita.finita || this.inPausa()) return;
    const diTurno = this.partita.giocatoreDiTurno();
    const g = diTurno && this.trova(diTurno.id);
    if (g && g.bot) {
      this.timerBot = setTimeout(() => this.mossaBot(), PAUSA_BOT_MS);
    }
  }

  mossaBot() {
    this.timerBot = null;
    if (this.controllaPartita()) return;
    const p = this.partita;
    const pg = p.giocatoreDiTurno();
    const g = this.trova(pg.id);
    if (!g || !g.bot) return;

    const scelta = sceltaBot(pg.mano, p.tavolo ? p.tavolo.combinazione : null, p.serve3Picche);
    let esito = scelta ? p.gioca(pg.id, scelta) : p.passa(pg.id);
    if (!esito.ok) {
      // Non dovrebbe mai succedere: per sicurezza il bot passa
      // (o, se sta aprendo il giro, gioca la carta più bassa).
      console.error(`Mossa del bot non valida (${esito.errore}): uso la mossa di riserva.`);
      esito = p.tavolo ? p.passa(pg.id) : p.gioca(pg.id, [pg.mano[0].id]);
    }
    this.dopoMossa();
  }

  // ----------------------------------------------------------
  //  Stato da inviare a un giocatore
  // ----------------------------------------------------------

  /**
   * Prepara ciò che il giocatore "id" può vedere.
   * ATTENZIONE: contiene solo le SUE carte; degli altri si invia solo il numero.
   */
  statoPer(id) {
    const p = this.partita;
    const stato = {
      codice: this.codice,
      mioId: id,
      hostId: this.hostId,
      fase: p ? 'gioco' : 'attesa',
      inPausa: this.inPausa(),
      risultato: this.risultato,
      precedente: this.precedenteVisibile(),
      log: this.log.slice(-20),
      giocatori: this.giocatori.map((g) => {
        const indice = p ? p.indiceDi(g.id) : -1;
        const pg = indice >= 0 ? p.giocatori[indice] : null;
        return {
          id: g.id,
          nome: g.nome,
          bot: g.bot,
          connesso: g.connesso,
          numeroCarte: pg ? pg.mano.length : null,
          finito: pg ? pg.finito : false,
          posizione: pg && pg.finito ? p.ordineArrivo.indexOf(indice) + 1 : null,
        };
      }),
    };

    if (p) {
      const mio = p.giocatori.find((g) => g.id === id);
      const diTurno = p.giocatoreDiTurno();
      stato.mano = mio ? mio.mano : [];
      stato.turnoId = diTurno ? diTurno.id : null;
      stato.serve3Picche = p.serve3Picche;
      stato.scambio = p.scambio;
      stato.tavolo = p.tavolo
        ? {
          carte: p.tavolo.carte,
          nome: p.giocatori[p.tavolo.indice].nome,
          descrizione: R.descriviGiocata(p.tavolo.combinazione, p.tavolo.carte),
        }
        : null;
    }
    return stato;
  }

  /** Nomi di vincitore e perdente precedenti, se sono ancora nella stanza. */
  precedenteVisibile() {
    if (!this.precedente) return null;
    const v = this.trova(this.precedente.vincitoreId);
    const l = this.trova(this.precedente.perdenteId);
    if (!v || !l) return null;
    return { vincitore: v.nome, perdente: l.nome };
  }
}

module.exports = { Stanza, pulisciNome, MAX_GIOCATORI };
