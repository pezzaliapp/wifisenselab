# WiFi Sense Lab — Prompt di progetto

Crea una PWA chiamata **WiFi Sense Lab**.

## Obiettivo
Realizzare una app dimostrativa, educativa e non invasiva che spieghi e simuli il concetto di WiFi sensing / RF sensing in condizioni controllate.

## IMPORTANTE
L'app NON deve spiare persone, NON deve accedere a router reali, NON deve intercettare traffico Wi-Fi e NON deve promettere visione attraverso i muri. Deve essere una simulazione didattica sicura.

## Funzioni principali

1. **Dashboard** con spiegazione semplice:
   - le onde Wi-Fi si propagano nell'ambiente;
   - la presenza o il movimento di una persona può alterare i segnali radio;
   - in laboratorio si possono rilevare presenza, movimento, postura grossolana, respiro o cadute.

2. **Simulatore grafico**:
   - mostra una stanza vista dall'alto;
   - router Wi-Fi al centro o in un angolo;
   - onde radio animate;
   - una persona stilizzata che può muoversi nella stanza;
   - variazione del segnale rappresentata con un grafico in tempo reale.

3. **Modalità demo**:
   - "Stanza vuota"
   - "Persona presente"
   - "Movimento"
   - "Respiro simulato"
   - "Caduta"
   - "Tracking approssimativo"

4. **Grafici**:
   - intensità segnale simulata;
   - variazione nel tempo;
   - livello di confidenza;
   - stato rilevato: presenza / movimento / fermo / caduta simulata.

5. **Interfaccia**:
   - stile moderno, scuro, tecnico ma chiaro;
   - mobile-first;
   - installabile come PWA;
   - funzionante offline;
   - nessun login, nessun tracciamento, nessun dato inviato a server.

6. **Sezione "Limiti reali"**:
   - non è una videocamera;
   - non identifica persone;
   - non vede dettagli del corpo;
   - funziona solo in condizioni controllate;
   - serve hardware e software specifico;
   - questa app è solo una simulazione.

## Stack tecnico
HTML, CSS e JavaScript puro in un unico file oppure React + Vite se preferibile.
Deve essere semplice da pubblicare su GitHub Pages.

## Output richiesto
- codice completo;
- grafica funzionante;
- simulazione animata;
- PWA installabile;
- manifest.json;
- service worker;
- README con spiegazione del progetto.

## Tono
Scientifico, trasparente, educativo.

**Nome:** WiFi Sense Lab
**Sottotitolo:** "Vedere il movimento, non le persone."
