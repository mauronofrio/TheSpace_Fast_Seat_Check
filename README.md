# The Space Cinema — Posti in Tempo Reale

Userscript per browser che mostra la disponibilità dei posti di The Space Cinema **senza aspettare il caricamento della pagina di prenotazione**.

---

## Funzionalità

### 1. Popover sugli orari

Passa il cursore su un orario nella pagina del cinema: appare un popover con il riepilogo dei posti disponibili per quella proiezione, suddivisi per categoria.

![Popover](popover.png)

- Si mostra dopo ~200 ms di hover (evita attivazioni accidentali)
- **Si chiude non appena il cursore lascia l'orario**, senza nessun click
- Mette in **cache** le risposte API: il secondo hover sulla stessa proiezione è istantaneo
- Per ogni area mostra: posti liberi / totali e una barra di riempimento proporzionale
- In fondo: totale liberi complessivo e percentuale di occupazione

### 2. Mappa grafica completa

Quando apri la pagina di scelta posti durante la prenotazione, lo script intercetta la risposta API e mostra **subito** la mappa grafica della sala prima che la pagina finisca di renderizzare.

![Mappa posti](popup.png)

Ogni poltrona è colorata per area:

| Colore | Area |
|--------|------|
| Verde `#6fce89` | Poltrone Verde (più economiche) |
| Blu `#273681` | Poltrone Blu |
| Rosso `#b34c37` | Poltrone Rosso (area centrale) |
| Giallo `#D67400` | VIP |
| Grigio scuro | Occupato / Riservato |

Il bottone **🎬 Mappa Posti** in basso a destra permette di riaprire la mappa senza ricaricare.

---

## Installazione

### Prerequisiti

Installa una di queste estensioni nel tuo browser:

| Browser | Estensione |
|---------|-----------|
| Chrome / Edge | [Tampermonkey](https://www.tampermonkey.net/) |
| Firefox | [Violentmonkey](https://violentmonkey.github.io/) o [Tampermonkey](https://www.tampermonkey.net/) |

### Installazione dello script

**Metodo 1 — diretto da GitHub (consigliato)**

1. Apri il file raw di `cinema_posti_veloci.user.js` su GitHub
2. Tampermonkey/Violentmonkey rileva automaticamente il file `.user.js` e mostra la schermata di installazione
3. Clicca **Installa**

**Metodo 2 — manuale**

1. Apri la dashboard di Tampermonkey → **Aggiungi nuovo script**
2. Incolla il contenuto di `cinema_posti_veloci.user.js`
3. Salva con `Ctrl+S`

---

## Utilizzo

1. Vai su [thespacecinema.it](https://www.thespacecinema.it) e naviga alla pagina di un cinema
2. Nella sezione **Film in programmazione**, passa il cursore su un orario → appare il popover
3. Se clicchi su un orario e vai alla scelta posti, la mappa grafica appare automaticamente

---

## Come funziona

Lo script agisce in due modi a seconda della pagina.

**Pagina orari** — usa event delegation su `a.session` con controllo `relatedTarget` per rilevare correttamente l'entrata/uscita del cursore senza falsi positivi sui nodi figli. Al primo hover chiama:

```
GET /api/microservice/booking/Session/{cinemaId}/{sessionId}/seats
```

`cinemaId` e `sessionId` vengono estratti dall'`href` del link, che ha il formato:

```
/prenotare-il-biglietto/summary/{cinemaId}/{filmCode}/{sessionId}
```

**Pagina prenotazione** — sovrascrive `window.fetch` e `XMLHttpRequest.prototype` per intercettare la risposta JSON con i dati della sala (riconosciuta dalla presenza di `result.seatRows`) e renderizzarla immediatamente in un overlay, bypassando l'attesa di ~30 secondi del sito.

---

## Struttura del progetto

```
cinema_posti_veloci.user.js   — userscript principale
popover.png                   — screenshot del popover sugli orari
popup.png                     — screenshot della mappa grafica completa
README.md                     — questo file
```

---

## Compatibilità

Testato su Chrome con Tampermonkey. Funziona su qualsiasi browser che supporti userscript.

Il sito usa **Next.js** con rendering dinamico: l'event delegation gestisce correttamente i nodi aggiunti al DOM dopo il caricamento iniziale, senza bisogno di MutationObserver.
