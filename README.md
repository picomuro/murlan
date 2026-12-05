# Murlan ♠ ♥ ♦ ♣

Il gioco di carte albanese **Murlan**, multiplayer online nel browser.
Server Node.js (Express + Socket.io), interfaccia in HTML/CSS/JavaScript puro.

---

## Com'è fatto il progetto

```
murlan/
├── server.js          ← avvia il server web e gestisce le connessioni (Socket.io)
├── package.json       ← dipendenze e comandi (npm start, npm test)
├── src/
│   ├── regole.js      ← carte, riconoscimento delle combinazioni, confronti
│   ├── partita.js     ← una partita: distribuzione, turni, giri, vincitore/perdente, scambio
│   ├── bot.js         ← la strategia (semplice) dei bot
│   └── stanza.js      ← stanze: giocatori, host, bot, pause, rientri
├── public/            ← ciò che vede il browser
│   ├── index.html
│   ├── style.css
│   └── client.js
└── test/              ← test automatici (npm test)
```

Il server controlla **tutte** le regole. Ogni browser riceve solo le proprie
carte (degli altri vede solo quante ne hanno) e invia le mosse; se una mossa non
è valida il server risponde con il motivo, che compare in rosso.

---

## 1. Avviare il gioco sul tuo computer

Ti serve **Node.js** (versione 18 o più recente). Per controllare, apri un
terminale (PowerShell) e scrivi:

```powershell
node --version
```

Poi, dalla cartella del progetto:

1. **Installa le dipendenze** (solo la prima volta, crea la cartella `node_modules`):
   ```powershell
   npm install
   ```
2. **Esegui i test** (facoltativo, ma utile dopo ogni modifica alle regole):
   ```powershell
   npm test
   ```
   Devi vedere `fail 0` alla fine.
3. **Avvia il server**:
   ```powershell
   npm start
   ```
   Compare `Murlan in ascolto su http://localhost:3000`.
4. Apri il browser su **http://localhost:3000**.

Per fermare il server: nel terminale premi `Ctrl + C`.

### Provare con più giocatori sullo stesso computer
Ogni **scheda** del browser è un giocatore diverso. Crea la stanza in una
scheda, copia il link e aprilo in un'altra scheda con un altro nome.
In alternativa l'host può aggiungere dei bot con **+ Aggiungi bot**.

### Provare dal telefono in casa
Il telefono deve essere sulla stessa rete Wi-Fi del computer. Trova l'indirizzo
IP del computer con `ipconfig` (riga "Indirizzo IPv4", es. `192.168.1.20`) e
apri dal telefono `http://192.168.1.20:3000`. Se non si apre, Windows potrebbe
chiederti di consentire Node.js nel firewall.

---

## 2. Pubblicare su Render

Render prende il codice da un repository **GitHub**, quindi prima va caricato lì.

### a) Caricare il progetto su GitHub
1. Su https://github.com crea un nuovo repository vuoto (es. `murlan`),
   **senza** README, .gitignore o licenza.
2. Nel terminale, dalla cartella del progetto:
   ```powershell
   git init
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Prima versione di Murlan"
   ```
   ```powershell
   git branch -M main
   ```
   ```powershell
   git remote add origin https://github.com/TUO-UTENTE/murlan.git
   ```
   ```powershell
   git push -u origin main
   ```
   (sostituisci `TUO-UTENTE` con il tuo nome utente GitHub).
   La cartella `node_modules` non viene caricata: lo impedisce il file `.gitignore`,
   e Render reinstalla le dipendenze da solo.

### b) Creare il servizio su Render
1. Su https://dashboard.render.com clicca **New → Web Service**.
2. Collega il repository `murlan`.
3. Impostazioni:
   | Campo | Valore |
   |---|---|
   | Language / Runtime | **Node** |
   | Branch | `main` |
   | Build Command | `npm install` |
   | Start Command | `npm start` |
   | Instance Type | **Free** va bene |
4. (Facoltativo) In **Advanced → Health Check Path** scrivi `/health`.
5. Clicca **Create Web Service** e aspetta che nei log compaia
   `Murlan in ascolto su ...`.

La porta **non** va impostata: Render la passa nella variabile `PORT` e
`server.js` la usa automaticamente. Il tuo gioco sarà su un indirizzo tipo
`https://murlan-xxxx.onrender.com`.

### c) Aggiornare il gioco dopo una modifica
```powershell
git add .
```
```powershell
git commit -m "Descrizione della modifica"
```
```powershell
git push
```
Render vede il push e ripubblica da solo (Auto-Deploy).

### Da sapere sul piano gratuito di Render
- Dopo **15 minuti senza visite** il server si "addormenta": la prima apertura
  successiva impiega circa un minuto.
- Le stanze sono tenute **in memoria**: se il server si riavvia (addormentamento,
  nuova pubblicazione) le stanze e le partite in corso si perdono. Durante una
  partita le connessioni aperte tengono sveglio il server.

---

## Regole implementate

- **Giocatori**: da 2 a 8 (umani + bot). In 2 compare l'avviso "modalità test".
- **Mazzo**: fino a 4 giocatori 1 mazzo (54 carte con 2 jolly); da 5 a 8 giocatori
  2 mazzi (108 carte, 4 jolly). Si distribuiscono tutte le carte; le avanzate
  vanno ai primi giocatori in ordine di posto.
- **Valori** dal più basso: 3 4 5 6 7 8 9 10 J Q K A 2, jolly nero, jolly rosso.
  I semi non contano.
- **Combinazioni**: singola (anche jolly), coppia, tris, scala di almeno 5 carte
  consecutive (il 2 solo dopo l'asso, niente giro, niente jolly), poker = 4 carte dello stesso valore.
- **Confronto**: stesso tipo e stesso numero di carte, valore più alto (per le
  scale conta la carta più alta). Carte uguali non battono. Il poker si gioca
  sopra qualsiasi cosa; un poker si batte solo con un poker più alto.
- **Giro**: chi passa può rientrare. Quando tutti gli altri in gioco passano di
  seguito, l'ultimo che ha giocato vince il giro e apre; se ha già finito le
  carte apre il successivo ancora in gioco.
- **Inizio**: la prima partita la apre chi ha il 3♠ (con 2 mazzi il primo in
  ordine di posto), e la prima giocata deve contenerlo.
- **Fine**: il primo che finisce le carte è il vincitore; l'ultimo con carte in
  mano è il perdente.
- **Partite successive**: scambio automatico e simultaneo — il perdente dà la sua
  carta più alta al vincitore, il vincitore dà la sua carta più bassa al
  perdente — e inizia il perdente. Se uno dei due ha lasciato la stanza: niente
  scambio e inizia chi ha il 3♠.
- **Bot**: aprono con la carta singola più bassa; rispondono con la combinazione
  più bassa dello stesso tipo; non usano il poker (tranne per rispondere a un
  poker); altrimenti passano. Circa 1 secondo tra una mossa e l'altra.
- **Disconnessioni**: se un umano si disconnette durante la partita, il gioco va
  in pausa senza limiti di tempo. Rientra aprendo la stanza con lo **stesso nome**
  (oppure semplicemente ricaricando la pagina). L'host può anche far prendere il
  suo posto a un bot. Nella sala d'attesa, chi si disconnette lascia la stanza.
- **Host**: se l'host si disconnette, il ruolo passa al primo umano connesso.
