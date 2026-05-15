# WiFi Sense Lab

**Vedere il movimento, non le persone.**

Una **PWA didattica** che spiega e simula il concetto di *WiFi sensing / RF sensing*
in condizioni controllate. Tutto avviene **localmente nel browser**: nessun segnale
Wi-Fi reale viene letto, nessun dato viene inviato a server, nessun login richiesto.

> ⚠️ **Disclaimer.** Questa app **non** spia persone, **non** accede ai router,
> **non** intercetta traffico Wi-Fi e **non** promette di "vedere attraverso i muri".
> È una simulazione educativa e trasparente, pensata per spiegare il concetto.

---

## Cosa fa

- **Dashboard** — Spiegazione semplice di propagazione, variazione e inferenza sui segnali.
- **Simulatore** — Stanza vista dall'alto con router, onde animate, persona stilizzata.
  Le metriche (RSSI, Δ, σ, confidenza) sono generate da un modello di rumore controllato.
- **Modalità demo** — Stanza vuota · Persona presente · Movimento · Respiro · Caduta · Tracking.
- **Grafici real-time** — Intensità segnale, variazione, confidenza, stato classificato.
- **Dal simulatore al reale** — Roadmap tecnica per passare alla detection vera:
  hardware (ESP32-S3, OpenWrt+Nexmon), toolchain open source (ESP32-CSI-Tool,
  Nexmon CSI, Atheros CSI Tool), letteratura e dataset (SignFi, Widar 3.0,
  FallDeFi), esempio di pipeline Python e integrazione WebSocket con questa PWA.
- **Limiti reali** — Sezione esplicita su cosa il WiFi sensing *non* è e *non* fa.
- **PWA** — Installabile su desktop e mobile, funziona **offline** dopo la prima visita.

## Stack

HTML + CSS + JavaScript "vanilla". Nessun framework, nessuna build, nessuna dipendenza.
Pronto per essere servito staticamente (GitHub Pages, Netlify, Vercel, un qualunque server).

```
wifisenselab/
├── index.html          # Pagina unica
├── styles.css          # Tema scuro mobile-first
├── app.js              # Simulatore, grafici, gestione UI, PWA install
├── sw.js               # Service worker (precache offline)
├── manifest.json       # Manifest PWA
├── icons/              # PNG 192, 512, maskable 512 + favicon
│   └── generate_icons.py  # Script PIL per rigenerarle
└── README.md
```

## Avvio locale

Il service worker richiede un'origine HTTP/HTTPS (non `file://`). Usa un qualsiasi
server statico:

```bash
# Python
python3 -m http.server 8000

# Node (se hai serve installato)
npx serve .
```

poi apri http://localhost:8000.

## Pubblicare su GitHub Pages

1. Esegui il push del repo su GitHub.
2. **Settings → Pages → Source:** *Deploy from a branch* → branch `main`, cartella `/ (root)`.
3. GitHub Pages servirà la PWA all'URL `https://<utente>.github.io/<repo>/`.
4. Apri l'URL: dopo il primo caricamento il service worker fa la pre-cache di tutti
   gli asset; la PWA funzionerà offline e mostrerà l'opzione *Installa* sui browser
   che la supportano (Chrome, Edge, Brave; su iOS via "Aggiungi alla schermata Home").

> Se ospiti in una sottocartella, gli URL nel manifest e nel service worker sono già
> relativi (`./` e `icons/...`), quindi non serve riconfigurarli.

## Architettura del simulatore

Il "rilevamento" è interamente **simulato** in `app.js`:

- Una funzione `updatePerson(dt)` aggiorna la posizione/comportamento della persona
  stilizzata in base alla modalità selezionata (cammino lemniscatato per *movimento*,
  oscillazione lenta per *respiro*, sequenza di waypoint per *tracking*, ecc.).
- `computeDetection()` produce un **RSSI simulato** in dBm sommando:
  - una baseline (~ −55 dBm),
  - un'attenuazione che dipende dalla distanza persona-router,
  - una componente specifica della modalità (impulso per la caduta, oscillazione
    periodica per il respiro, jitter per il movimento, ecc.),
  - rumore colorato controllato dal cursore *Rumore ambientale*.
- La **confidenza** è una funzione monotona dell'energia di movimento e della
  sensibilità, penalizzata dal rumore.
- I grafici sono disegnati su `<canvas>` con un piccolo line-chart custom (no librerie).

Nessuna parte del codice richiede permessi del browser oltre al service worker, e
non si effettuano **fetch di rete a runtime**.

## Privacy

- Nessun tracciamento, nessuna analytics.
- Nessuna richiesta di rete a terze parti.
- Il service worker mette in cache **solo asset di questa origine**.

## Etica

Il WiFi sensing reale, in condizioni di laboratorio, è una tecnologia promettente
per assistenza ad anziani, rilevamento cadute e sicurezza domestica — ma può
diventare invasiva se applicata senza consenso. Trasparenza, finalità chiare e
informativa adeguata sono **imprescindibili**. Questa app è solo un'introduzione
didattica al concetto.

## Licenza

Codice rilasciato come materiale didattico. Usa, modifica, distribuisci.
