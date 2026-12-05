/*
 * ============================================================
 *  CLIENT: il codice che gira nel browser di ogni giocatore
 * ============================================================
 * Il client NON decide nulla sulle regole: mostra lo stato che
 * riceve dal server e invia le azioni del giocatore (gioca, passo...).
 * Se una giocata non è valida è il server a dirlo, e noi mostriamo
 * il messaggio.
 */

// Connessione al server (Socket.io si riconnette da solo se cade la rete).
const socket = io();

// ------------------------------------------------------------
//  Variabili di stato
// ------------------------------------------------------------
let stato = null;               // ultimo stato ricevuto dal server
let selezionate = new Set();    // id delle carte che ho selezionato
let errore = '';                // messaggio di errore da mostrare

// Dove salviamo la "sessione" (codice stanza + chiave segreta) per rientrare
// dopo aver ricaricato la pagina. sessionStorage è separato per ogni scheda,
// così si possono provare più giocatori in schede diverse dello stesso browser.
const CHIAVE_SESSIONE = 'murlan-sessione';
const CHIAVE_NOME = 'murlan-nome';

// Codice della stanza preso dal link (es. https://.../?stanza=KTRW)
const codiceDaLink = (new URLSearchParams(location.search).get('stanza') || '').toUpperCase();

// Etichette dei valori delle carte (stessi numeri usati dal server).
const ETICHETTE = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2',
};

// Scorciatoia per prendere un elemento della pagina dal suo id.
const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------
//  Sessione salvata
// ------------------------------------------------------------
function leggiSessione() {
  try { return JSON.parse(sessionStorage.getItem(CHIAVE_SESSIONE)); } catch { return null; }
}
function salvaSessione(dati) {
  sessionStorage.setItem(CHIAVE_SESSIONE, JSON.stringify(dati));
  localStorage.setItem(CHIAVE_NOME, dati.nome); // per ricordare il nome la prossima volta
  // Mettiamo il codice nell'indirizzo, così ricaricando si resta nella stanza.
  history.replaceState(null, '', `?stanza=${dati.codice}`);
}
function cancellaSessione() {
  sessionStorage.removeItem(CHIAVE_SESSIONE);
}

// ------------------------------------------------------------
//  Utilità per creare elementi HTML
// ------------------------------------------------------------

/** Crea un elemento con classe e testo (il testo è sempre sicuro: niente HTML). */
function crea(tag, classe, testo) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (testo !== undefined) el.textContent = testo;
  return el;
}

/** Crea il disegno di una carta. */
function creaCarta(carta) {
  const el = crea('div', 'carta');
  if (carta.rango >= 16) {
    // Jolly: 16 = nero, 17 = rosso
    el.classList.add('jolly');
    if (carta.rango === 17) el.classList.add('rossa');
    el.append(crea('span', 'valore', 'JOLLY'), crea('span', 'seme', '★'));
    el.title = carta.rango === 17 ? 'Jolly rosso' : 'Jolly nero';
  } else {
    if (carta.seme === '♥' || carta.seme === '♦') el.classList.add('rossa');
    el.append(crea('span', 'valore', ETICHETTE[carta.rango]), crea('span', 'seme', carta.seme));
  }
  return el;
}

/** Mostra un messaggio temporaneo in basso. */
let timerToast = null;
function toast(testo) {
  const t = $('toast');
  t.textContent = testo;
  t.classList.remove('nascosta');
  clearTimeout(timerToast);
  timerToast = setTimeout(() => t.classList.add('nascosta'), 2800);
}

/** Mostra solo una delle tre schermate. */
function mostraSchermata(nome) {
  for (const s of ['home', 'attesa', 'gioco']) {
    $(`schermata-${s}`).classList.toggle('nascosta', s !== nome);
  }
}

// ------------------------------------------------------------
//  Entrata nella stanza
// ------------------------------------------------------------

/** Gestisce la risposta del server quando entro in una stanza. */
function dopoEntrata(risposta) {
  if (!risposta.ok) {
    toast(risposta.errore);
    return;
  }
  salvaSessione({ codice: risposta.codice, token: risposta.token, nome: risposta.nome });
}

function nomeScritto() {
  const nome = $('campo-nome').value.trim();
  if (!nome) {
    toast('Scrivi prima il tuo nome.');
    $('campo-nome').focus();
  }
  return nome;
}

$('btn-crea').addEventListener('click', () => {
  const nome = nomeScritto();
  if (nome) socket.emit('creaStanza', { nome }, dopoEntrata);
});

$('btn-entra').addEventListener('click', () => {
  const nome = nomeScritto();
  const codice = $('campo-codice').value.trim().toUpperCase();
  if (!nome) return;
  if (codice.length !== 4) {
    toast('Il codice della stanza ha 4 lettere.');
    return;
  }
  socket.emit('entraStanza', { nome, codice }, dopoEntrata);
});

// Invio da tastiera nei campi della home
$('campo-nome').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') ($('campo-codice').value ? $('btn-entra') : $('btn-crea')).click();
});
$('campo-codice').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-entra').click(); });

/**
 * Quando la connessione è pronta (anche dopo una riconnessione) proviamo
 * a rientrare nella stanza in cui eravamo.
 */
function tentaRientro() {
  const sessione = leggiSessione();
  if (!sessione || (codiceDaLink && codiceDaLink !== sessione.codice)) {
    if (!stato) mostraSchermata('home');
    return;
  }
  socket.emit('riprendi', { codice: sessione.codice, token: sessione.token }, (risposta) => {
    if (risposta.ok) return dopoEntrata(risposta);
    // Il token non vale più (es. eravamo in sala d'attesa e siamo stati tolti):
    // proviamo a rientrare con il nome.
    socket.emit('entraStanza', { codice: sessione.codice, nome: sessione.nome }, (r2) => {
      if (r2.ok) return dopoEntrata(r2);
      cancellaSessione();
      stato = null;
      mostraSchermata('home');
      toast(r2.errore);
    });
  });
}

socket.on('connect', tentaRientro);

socket.on('disconnect', () => {
  toast('Connessione persa: provo a riconnettermi…');
});

socket.on('sostituito', () => {
  // Lo stesso giocatore è stato aperto in un'altra finestra.
  cancellaSessione();
  stato = null;
  mostraSchermata('home');
  toast('Sei entrato nella stanza da un\'altra finestra: qui sei uscito.');
});

// Ogni volta che il server invia lo stato aggiornato, ridisegniamo tutto.
socket.on('stato', (nuovoStato) => {
  const eraMioTurno = stato && stato.turnoId === stato.mioId;
  stato = nuovoStato;
  // Togliamo dalla selezione le carte che non ho più.
  const idInMano = new Set((stato.mano || []).map((c) => c.id));
  selezionate = new Set([...selezionate].filter((id) => idInMano.has(id)));
  // L'errore resta visibile solo finché è ancora il mio turno.
  if (eraMioTurno && stato.turnoId !== stato.mioId) errore = '';
  disegna();
});

// ------------------------------------------------------------
//  Disegno delle schermate
// ------------------------------------------------------------
function disegna() {
  if (!stato) return mostraSchermata('home');
  if (stato.fase === 'attesa') disegnaAttesa();
  else disegnaPartita();
}

function nomeDi(id) {
  const g = stato.giocatori.find((x) => x.id === id);
  return g ? g.nome : '?';
}

// ---------- Sala d'attesa ----------
function disegnaAttesa() {
  mostraSchermata('attesa');
  const sonoHost = stato.hostId === stato.mioId;
  const n = stato.giocatori.length;

  $('testo-codice').textContent = stato.codice;
  $('campo-link').value = `${location.origin}/?stanza=${stato.codice}`;

  // Risultato dell'ultima partita
  const box = $('box-risultato');
  box.replaceChildren();
  if (stato.risultato) {
    const r = stato.risultato;
    box.append(
      crea('h2', '', 'Partita finita!'),
      crea('p', 'grande', `🏆 Vincitore: ${r.vincitore}`),
      crea('p', 'grande', `😞 Perdente: ${r.perdente}`)
    );
    const ol = crea('ol');
    r.classifica.forEach((nome) => ol.append(crea('li', '', nome)));
    box.append(ol);
    if (stato.precedente) {
      const p = stato.precedente;
      box.append(crea('p', 'grigio',
        `Nella prossima partita ${p.perdente} darà la sua carta più alta a ${p.vincitore}, `
        + `${p.vincitore} darà la sua più bassa a ${p.perdente}, e inizierà ${p.perdente}.`));
    } else {
      box.append(crea('p', 'grigio', 'Il vincitore o il perdente ha lasciato la stanza: nella prossima partita niente scambio, inizia chi ha il 3♠.'));
    }
  }
  box.classList.toggle('nascosta', !stato.risultato);

  // Elenco giocatori
  $('conta-giocatori').textContent = `(${n}/8)`;
  const lista = $('lista-attesa');
  lista.replaceChildren();
  for (const g of stato.giocatori) {
    const li = crea('li');
    const sinistra = crea('span', '', g.nome);
    if (g.id === stato.mioId) sinistra.append(crea('span', 'etichetta', 'tu'));
    if (g.id === stato.hostId) sinistra.append(crea('span', 'etichetta oro', '👑 host'));
    if (g.bot) sinistra.append(crea('span', 'etichetta', '🤖 bot'));
    li.append(sinistra);
    if (sonoHost && g.bot) {
      const togli = crea('button', 'btn btn-mini', 'Togli');
      togli.addEventListener('click', () => socket.emit('rimuoviBot', { id: g.id }, mostraEsito));
      li.append(togli);
    }
    lista.append(li);
  }

  // Pulsanti dell'host
  $('azioni-host').classList.toggle('nascosta', !sonoHost);
  $('attesa-host').classList.toggle('nascosta', sonoHost);
  $('btn-bot').disabled = n >= 8;
  $('btn-avvia').disabled = n < 2;
  $('btn-avvia').textContent = stato.risultato ? 'Nuova partita' : 'Avvia partita';
  $('avviso-due').classList.toggle('nascosta', n !== 2);
}

// ---------- Partita ----------
function disegnaPartita() {
  mostraSchermata('gioco');
  const sonoHost = stato.hostId === stato.mioId;
  const mioTurno = stato.turnoId === stato.mioId && !stato.inPausa;
  const io = stato.giocatori.find((g) => g.id === stato.mioId);

  // Banner di pausa
  const banner = $('banner-pausa');
  banner.replaceChildren();
  const disconnessi = stato.giocatori.filter((g) => !g.bot && !g.connesso);
  if (stato.inPausa) {
    banner.append(crea('div', '',
      `⏸ Partita in pausa: aspettiamo che rientri ${disconnessi.map((g) => g.nome).join(', ')}. `
      + `Per rientrare: entrare nella stanza ${stato.codice} con lo stesso nome.`));
    if (sonoHost) {
      for (const g of disconnessi) {
        const riga = crea('div', 'riga');
        const b = crea('button', 'btn btn-mini', `Fai giocare un bot al posto di ${g.nome}`);
        b.addEventListener('click', () => {
          if (confirm(`Un bot prenderà il posto e le carte di ${g.nome} fino alla fine della partita. Confermi?`)) {
            socket.emit('sostituisciConBot', { id: g.id }, mostraEsito);
          }
        });
        riga.append(b);
        banner.append(riga);
      }
    }
  }
  banner.classList.toggle('nascosta', !stato.inPausa);

  // Giocatori al tavolo
  const lista = $('lista-gioco');
  lista.replaceChildren();
  for (const g of stato.giocatori) {
    const li = crea('li');
    if (g.id === stato.turnoId && !g.finito) li.classList.add('di-turno');
    if (g.finito) li.classList.add('finito');
    if (!g.bot && !g.connesso) li.classList.add('disconnesso');

    let nome = g.nome;
    if (g.id === stato.mioId) nome += ' (tu)';
    if (g.bot) nome = `🤖 ${nome}`;
    if (g.id === stato.turnoId) nome = `▶ ${nome}`;
    li.append(crea('span', 'nome', nome));

    let info;
    if (g.finito) info = g.posizione === 1 ? '🏆 1° – vincitore' : `finito (${g.posizione}°)`;
    else info = `${g.numeroCarte} ${g.numeroCarte === 1 ? 'carta' : 'carte'}`;
    if (!g.bot && !g.connesso) info += ' · 🔌 disconnesso';
    li.append(crea('span', 'info', info));
    lista.append(li);
  }

  // Tavolo
  const carteTavolo = $('tavolo-carte');
  carteTavolo.replaceChildren();
  if (stato.tavolo) {
    $('tavolo-info').textContent = `${stato.tavolo.nome}: ${stato.tavolo.descrizione}`;
    stato.tavolo.carte.forEach((c) => carteTavolo.append(creaCarta(c)));
  } else {
    $('tavolo-info').textContent = stato.turnoId
      ? `Tavolo vuoto: ${nomeDi(stato.turnoId)} apre il giro`
      : 'Tavolo vuoto';
  }

  // Di chi è il turno
  const testoTurno = $('testo-turno');
  testoTurno.classList.toggle('mio', mioTurno);
  if (stato.inPausa) {
    testoTurno.textContent = 'Partita in pausa';
  } else if (mioTurno) {
    let t = stato.tavolo ? 'Tocca a te! Gioca qualcosa di più alto o passa.' : 'Tocca a te! Apri il giro con qualsiasi combinazione.';
    if (stato.serve3Picche) t += ' La prima giocata deve contenere il 3♠.';
    testoTurno.textContent = t;
  } else {
    testoTurno.textContent = `Turno di ${nomeDi(stato.turnoId)}`;
  }

  // Messaggio di errore
  $('messaggio-errore').textContent = errore;
  $('messaggio-errore').classList.toggle('nascosta', !errore);

  // La mia mano
  const mano = $('mia-mano');
  mano.replaceChildren();
  mano.classList.toggle('non-mio-turno', !mioTurno);
  const hoFinito = io && io.finito;
  if (hoFinito) {
    mano.append(crea('div', 'messaggio-finito',
      io.posizione === 1 ? '🏆 Hai vinto! Guarda come va a finire per gli altri.' : '🎉 Hai finito le carte! Guarda come va a finire.'));
  } else {
    for (const c of stato.mano) {
      const el = creaCarta(c);
      if (selezionate.has(c.id)) el.classList.add('selezionata');
      el.addEventListener('click', () => {
        if (selezionate.has(c.id)) selezionate.delete(c.id);
        else selezionate.add(c.id);
        disegna();
      });
      mano.append(el);
    }
  }

  // Pulsanti
  $('btn-gioca').classList.toggle('nascosta', !!hoFinito);
  $('btn-passo').classList.toggle('nascosta', !!hoFinito);
  $('btn-gioca').disabled = !mioTurno || selezionate.size === 0;
  $('btn-passo').disabled = !mioTurno || !stato.tavolo;

  // Registro (il più recente in alto)
  const log = $('lista-log');
  log.replaceChildren();
  [...stato.log].reverse().forEach((riga) => log.append(crea('li', '', riga)));
}

// ------------------------------------------------------------
//  Azioni
// ------------------------------------------------------------

/** Mostra l'errore restituito dal server (se c'è) come messaggio temporaneo. */
function mostraEsito(risposta) {
  if (risposta && !risposta.ok) toast(risposta.errore);
}

$('btn-gioca').addEventListener('click', () => {
  socket.emit('gioca', { carte: [...selezionate] }, (risposta) => {
    if (risposta.ok) {
      selezionate.clear();
      errore = '';
    } else {
      errore = risposta.errore;
    }
    disegna();
  });
});

$('btn-passo').addEventListener('click', () => {
  socket.emit('passa', null, (risposta) => {
    errore = risposta.ok ? '' : risposta.errore;
    if (risposta.ok) selezionate.clear();
    disegna();
  });
});

$('btn-bot').addEventListener('click', () => socket.emit('aggiungiBot', null, mostraEsito));
$('btn-avvia').addEventListener('click', () => socket.emit('avvia', null, mostraEsito));

$('btn-esci').addEventListener('click', () => {
  socket.emit('esci', null, (risposta) => {
    if (!risposta.ok) return toast(risposta.errore);
    cancellaSessione();
    stato = null;
    history.replaceState(null, '', '/');
    mostraSchermata('home');
  });
});

$('btn-copia').addEventListener('click', () => {
  const link = $('campo-link').value;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(link)
      .then(() => toast('Link copiato! Mandalo ai tuoi amici.'))
      .catch(() => { $('campo-link').select(); toast('Copia il link selezionato.'); });
  } else {
    $('campo-link').select();
    toast('Copia il link selezionato.');
  }
});

// ------------------------------------------------------------
//  Avvio della pagina
// ------------------------------------------------------------
$('campo-nome').value = localStorage.getItem(CHIAVE_NOME) || '';
$('campo-codice').value = codiceDaLink;
mostraSchermata('home');
