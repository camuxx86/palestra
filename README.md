# Palestra

Web app (PWA) per allenarsi in palestra dall'iPhone: schede, registro di serie e carichi, timer di recupero, storico e progressi. Funziona offline e salva i dati solo sul telefono.

**Apri:** https://camuxx86.github.io/palestra/ → in Safari: Condividi → "Aggiungi alla schermata Home", poi usa sempre l'icona (i dati di Safari e dell'app installata sono separati).

## Funzioni

- Schede con giorni della settimana, intervalli di serie/ripetizioni/peso, recuperi, superserie ed esercizi facoltativi.
- Allenamento con i valori dell'ultima volta già compilati, avviso quando si può salire di un gradino di peso, timer di recupero automatico.
- "Ho saltato oggi": riorganizza la settimana (mai due giorni di pesi di fila; se non c'è posto cade prima il cardio; il lunedì si riparte).
- Dettaglio esercizio con foto inizio/fine, note di esecuzione e mappa dei muscoli.
- Progressi per esercizio (massimale stimato, record) e storico.
- Esporta/Importa su file JSON (backup e caricamento schede).

## Limiti su iPhone

Il suono di fine recupero funziona solo con app aperta e schermo acceso; niente vibrazione; nessun accesso ad Apple Salute (serve un'app nativa).

## Struttura

- `index.html`, `css/style.css`, `sw.js` (offline), `manifest.webmanifest`
- `js/logic.js` logica pura (testabile con `node test/logic.test.js`)
- `js/exercises.js` libreria esercizi, `js/bodymap.js` mappa muscoli, `js/drawings.js` illustrazioni, `js/app.js` interfaccia

## Crediti

- Foto esercizi: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (dichiarato Unlicense), caricate direttamente da GitHub e non incluse in questo repository.
- Mappa muscoli: dati SVG di [body-highlighter](https://github.com/lahaxearnaud/body-highlighter), licenza MIT © 2020 GV79 (vedi `LICENSE-body-highlighter.txt`).

Indicazioni generiche: non sostituiscono il parere di medico o fisioterapista.
