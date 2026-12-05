'use strict';
/*
 * ============================================================
 *  PARTITA: turni, giri, chi vince e chi perde
 * ============================================================
 * Una "Partita" gestisce una singola mano di Murlan, dalla distribuzione
 * delle carte fino al perdente. Come regole.js non sa nulla di rete o
 * di connessioni: riceve le mosse ("gioca", "passa") e risponde se
 * sono valide. Viene usata dalla Stanza (stanza.js).
 */

const R = require('./regole');

/** Mescola le carte (algoritmo di Fisher-Yates). Restituisce una copia. */
function mescola(carte, casuale = Math.random) {
  const copia = [...carte];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(casuale() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Distribuisce TUTTE le carte una alla volta, in ordine di posto.
 * Le carte avanzate finiscono così ai primi giocatori:
 * es. 54 carte a 4 giocatori -> 14, 14, 13, 13.
 */
function distribuisci(carte, numeroGiocatori) {
  const mani = Array.from({ length: numeroGiocatori }, () => []);
  carte.forEach((c, i) => mani[i % numeroGiocatori].push(c));
  return mani;
}

/** Fino a 4 giocatori 1 mazzo, da 5 a 8 giocatori 2 mazzi. */
function numeroMazziPer(numeroGiocatori) {
  return numeroGiocatori <= 4 ? 1 : 2;
}

class Partita {
  /**
   * @param giocatori  elenco in ordine di posto: [{ id, nome }, ...]
   * @param opzioni
   *   - precedente: { vincitoreId, perdenteId } della partita precedente (o null)
   *   - onEvento:   funzione chiamata con un testo per ogni cosa che succede
   *   - mani:       (solo per i test) mani già pronte invece di mescolare
   *   - casuale:    (solo per i test) generatore di numeri casuali
   */
  constructor(giocatori, opzioni = {}) {
    const n = giocatori.length;
    if (n < 2 || n > 8) throw new Error('Servono da 2 a 8 giocatori.');

    this.onEvento = opzioni.onEvento || (() => {});

    const mani = opzioni.mani
      || distribuisci(mescola(R.creaMazzi(numeroMazziPer(n)), opzioni.casuale), n);

    this.giocatori = giocatori.map((g, i) => ({
      id: g.id,
      nome: g.nome,
      mano: R.ordinaCarte(mani[i]),
      finito: false,
    }));

    this.tavolo = null;          // { combinazione, carte, indice } oppure null se vuoto
    this.ultimoGiocatore = null; // indice di chi ha giocato per ultimo nel giro
    this.passiDiFila = 0;        // quanti "passo" consecutivi dall'ultima giocata
    this.ordineArrivo = [];      // indici dei giocatori in ordine di uscita
    this.finita = false;
    this.perdente = null;        // indice del perdente a fine partita
    this.serve3Picche = false;   // la prima giocata deve contenere il 3♠?
    this.scambio = null;         // descrizione dello scambio di carte (se fatto)

    // --- Chi inizia? ---
    const prec = opzioni.precedente;
    const iVincitore = prec ? this.indiceDi(prec.vincitoreId) : -1;
    const iPerdente = prec ? this.indiceDi(prec.perdenteId) : -1;

    if (iVincitore >= 0 && iPerdente >= 0 && iVincitore !== iPerdente) {
      // Vincitore e perdente sono ancora qui: scambio carte e inizia il perdente.
      this.eseguiScambio(iVincitore, iPerdente);
      this.turno = iPerdente;
      this.onEvento(`Inizia ${this.giocatori[iPerdente].nome} (ha perso la partita precedente).`);
    } else {
      // Inizia chi ha il 3♠ (il primo in ordine di posto, se con 2 mazzi sono due).
      const i3 = this.giocatori.findIndex((g) => g.mano.some(R.e3Picche));
      if (i3 >= 0) {
        this.turno = i3;
        this.serve3Picche = true;
        this.onEvento(`Inizia ${this.giocatori[i3].nome}, che ha il 3♠: la prima giocata deve contenerlo.`);
      } else {
        this.turno = 0; // succede solo nei test con mani inventate
      }
    }
  }

  // ----------------------------------------------------------
  //  Funzioni di supporto
  // ----------------------------------------------------------

  indiceDi(id) {
    return this.giocatori.findIndex((g) => g.id === id);
  }

  /** Indici dei giocatori che hanno ancora carte. */
  attivi() {
    return this.giocatori.map((g, i) => i).filter((i) => !this.giocatori[i].finito);
  }

  /** Il prossimo giocatore in senso orario (indice crescente) ancora in gioco. */
  prossimoAttivo(indice) {
    const n = this.giocatori.length;
    for (let passo = 1; passo <= n; passo++) {
      const i = (indice + passo) % n;
      if (!this.giocatori[i].finito) return i;
    }
    return indice;
  }

  /** Il giocatore di turno (oggetto) oppure null se la partita è finita. */
  giocatoreDiTurno() {
    return this.finita ? null : this.giocatori[this.turno];
  }

  /**
   * Scambio automatico a inizio partita (simultaneo):
   *  - il perdente dà la sua carta più ALTA al vincitore
   *  - il vincitore dà la sua carta più BASSA al perdente
   */
  eseguiScambio(iVincitore, iPerdente) {
    const vincitore = this.giocatori[iVincitore];
    const perdente = this.giocatori[iPerdente];
    // Le mani sono già ordinate: la prima carta è la più bassa, l'ultima la più alta.
    const daVincitore = vincitore.mano[0];
    const daPerdente = perdente.mano[perdente.mano.length - 1];

    vincitore.mano = R.ordinaCarte([...vincitore.mano.slice(1), daPerdente]);
    perdente.mano = R.ordinaCarte([...perdente.mano.slice(0, -1), daVincitore]);

    this.scambio = `${perdente.nome} ha dato ${R.nomeCarta(daPerdente)} a ${vincitore.nome}; `
      + `${vincitore.nome} ha dato ${R.nomeCarta(daVincitore)} a ${perdente.nome}.`;
    this.onEvento(`Scambio di carte: ${this.scambio}`);
  }

  /** Controlla che sia il turno di questo giocatore. */
  controllaTurno(id) {
    if (this.finita) return { errore: 'La partita è finita.' };
    const i = this.indiceDi(id);
    if (i < 0) return { errore: 'Non fai parte di questa partita.' };
    if (i !== this.turno) return { errore: 'Non è il tuo turno.' };
    return { indice: i };
  }

  // ----------------------------------------------------------
  //  Le due mosse possibili: GIOCARE o PASSARE
  // ----------------------------------------------------------

  /**
   * Il giocatore "id" gioca le carte con gli id indicati.
   * Restituisce { ok: true } oppure { ok: false, errore: '...' }.
   */
  gioca(id, idCarte) {
    const controllo = this.controllaTurno(id);
    if (controllo.errore) return { ok: false, errore: controllo.errore };
    const i = controllo.indice;
    const g = this.giocatori[i];

    if (!Array.isArray(idCarte) || idCarte.length === 0) {
      return { ok: false, errore: 'Seleziona almeno una carta.' };
    }
    if (new Set(idCarte).size !== idCarte.length) {
      return { ok: false, errore: 'Hai selezionato la stessa carta due volte.' };
    }
    const carte = idCarte.map((idCarta) => g.mano.find((c) => c.id === idCarta));
    if (carte.some((c) => !c)) {
      return { ok: false, errore: 'Una delle carte selezionate non è nella tua mano.' };
    }

    const comb = R.riconosciCombinazione(carte);
    if (comb.errore) return { ok: false, errore: comb.errore };

    if (this.serve3Picche && !carte.some(R.e3Picche)) {
      return { ok: false, errore: 'La prima giocata della partita deve contenere il 3 di picche (3♠).' };
    }

    const confronto = R.confrontaCombinazioni(comb, this.tavolo ? this.tavolo.combinazione : null);
    if (!confronto.ok) return { ok: false, errore: confronto.motivo };

    // --- La giocata è valida: la applichiamo ---
    g.mano = g.mano.filter((c) => !idCarte.includes(c.id));
    const carteOrdinate = R.ordinaCarte(carte);
    this.tavolo = { combinazione: comb, carte: carteOrdinate, indice: i };
    this.ultimoGiocatore = i;
    this.passiDiFila = 0;
    this.serve3Picche = false;
    this.onEvento(`${g.nome}: ${R.descriviGiocata(comb, carteOrdinate)}`);

    if (g.mano.length === 0) {
      g.finito = true;
      this.ordineArrivo.push(i);
      if (this.ordineArrivo.length === 1) {
        this.onEvento(`🏆 ${g.nome} ha finito le carte per primo: è il VINCITORE!`);
      } else {
        this.onEvento(`${g.nome} ha finito le carte (${this.ordineArrivo.length}° posto).`);
      }
      // Se resta un solo giocatore con carte, la partita è finita.
      if (this.attivi().length === 1) {
        this.termina();
        return { ok: true };
      }
    }

    this.turno = this.prossimoAttivo(i);
    return { ok: true };
  }

  /** Il giocatore "id" passa. */
  passa(id) {
    const controllo = this.controllaTurno(id);
    if (controllo.errore) return { ok: false, errore: controllo.errore };
    const i = controllo.indice;

    if (!this.tavolo) {
      return { ok: false, errore: 'Stai aprendo il giro: devi giocare una combinazione, non puoi passare.' };
    }

    this.passiDiFila++;
    this.onEvento(`${this.giocatori[i].nome} passa.`);

    // Quanti "passo" servono per chiudere il giro? Tutti i giocatori ancora
    // in gioco tranne chi ha giocato per ultimo (se ha finito le carte non
    // è più in gioco, quindi devono passare proprio tutti).
    const u = this.ultimoGiocatore;
    const necessari = this.attivi().filter((j) => j !== u).length;

    if (this.passiDiFila >= necessari) {
      // Giro vinto da chi ha giocato per ultimo: il tavolo si svuota.
      const vincitoreGiro = this.giocatori[u];
      const apre = vincitoreGiro.finito ? this.prossimoAttivo(u) : u;
      this.onEvento(
        vincitoreGiro.finito
          ? `Giro vinto da ${vincitoreGiro.nome}, che ha già finito: apre ${this.giocatori[apre].nome}.`
          : `Giro vinto da ${vincitoreGiro.nome}: apre il nuovo giro.`
      );
      this.tavolo = null;
      this.ultimoGiocatore = null;
      this.passiDiFila = 0;
      this.turno = apre;
    } else {
      this.turno = this.prossimoAttivo(i);
    }
    return { ok: true };
  }

  /** Chiamata quando resta un solo giocatore con carte: è il perdente. */
  termina() {
    const [ultimo] = this.attivi();
    this.perdente = ultimo;
    this.ordineArrivo.push(ultimo);
    this.finita = true;
    this.turno = null;
    this.onEvento(`😞 ${this.giocatori[ultimo].nome} è rimasto con le carte in mano: è il PERDENTE.`);
  }

  /** Vincitore (oggetto giocatore) a partita finita. */
  vincitore() {
    return this.finita ? this.giocatori[this.ordineArrivo[0]] : null;
  }
}

module.exports = { Partita, mescola, distribuisci, numeroMazziPer };
