# Life OS — sistema nativo condiviso

## Obiettivo e criteri

Conservare struttura, font iOS, colori dei turni, più inferiore e dati esistenti. Le stesse funzioni visive usano gli stessi componenti; non rendere indistinguibili controlli, contenuti e grafici. Budget Finanza conserva il nuovo padding20. Riuso effettivo nelle quattro sezioni, moduli e navigazione; nessuna dipendenza aggiunta.

Accettazione: checkbox uguali e con target44; titoli di riga Body17 e metadati Footnote13; superfici e margini da token; card standard20/compatte16/gruppi per righe; categorie personalizzate conservate; fallback icona neutra per nomi sconosciuti. Temi, testo grande, casi vuoti e affollati, aggiunta e modifica restano verificabili al simulatore.

## Struttura preservata

Home: giorni → riepilogo → abitudini → todo≤3 → budget. Attività: categorie → liste per stato. Calendario: mese/turni → giorno → eventi. Finanza: Panoramica/Extra → pagine secondarie esistenti. Barra inferiore condivisa, moduli nativi in sheet. Nessun nuovo livello o nuova funzione.

## Regole del sistema

- Spaziatura: scala4pt (2pt soltanto microseparazioni). Gutter schermo20, inset lista16, gap sezioni24, gap lista16. Clearance finale condivisa48 per mantenere gli ultimi comandi sopra la barra flottante. Nessun padding numerico nelle schermate.
- Card: normale padding20/gap16; compatta padding16/gap12; gruppo di righe inset16 e separatori allineati al testo. Raggio24 per card custom; gruppi List/Form conservano il trattamento nativo iOS. Controlli raggio12, badge6, giorni12, capsule soltanto navigazione e stati.
- Tipografia: Body17 per contenuto, Headline17 per titoli sezione, Subheadline15 per azioni secondarie, Footnote13 per metadati, Caption11–12 per assi/legende e calendario denso. Valori Title/Title2; Dynamic Type di sistema. Non ridurre indiscriminatamente il testo per farlo entrare.
- Colori: accento platino per interazione/icone; testo primario e secondario; verde/rosso desaturati soltanto per direzione finanziaria; warning/danger/success per stato. Turni con palette esistente. Nessun colore inventato per categoria.
- Icone: SF Symbols monocromi, stessa scala e peso per ruolo. Il completamento usa lo stesso controllo; riempimento solo per stato completato. Categoria sconosciuta→tag; nessuna modifica automatica al nome o ai dati.
- Motion: risposta breve condivisa, rispetta Reduce Motion; la selezione del calendario resta immediata. Feedback aptico delle routine dopo successo confermato.

## Componenti e responsabilità

Primitive: NativeIcon/NativeIconButton, NativeCheckmark/NativeCompletionButton, NativeDisclosureIndicator, NativeStatusBadge, NativeSelectionSurface, NativeInlineMessage.
Composti: NativeCard(density:), NativeGroupedCard, NativeRowText, NativeSectionHeader. Pattern: NativeListAppearance per List/Form, NativeBottomNavigation per le quattro destinazioni, NativeBudgetHero per il contenuto finanziario (calcoli fuori dal componente).

I componenti descrivono presentazione e tap. Non eseguono query, non contengono calcoli finanziari e non riscrivono record. Le schermate mantengono CRUD, caricamento, errori e stato. I controlli disabilitati e gli errori rimangono visibili/accessibili.

Catalogo categorie: le categorie di spesa canoniche provengono da Input.categories; le scelte di entrata e le icone risiedono in un catalogo presentazionale. Alias normalizzati solo per presentazione, corrispondenze di parola per evitare falsi positivi. Nomi personalizzati conservati nel picker e nei dati; categorie Attività lette dal server, mai sostituite con un elenco fisso.

## Modifiche future

Usare prima un componente esistente. Aggiungere un token o una variante solo per un ruolo effettivamente usato. Grafici, ring e geometria del calendario hanno misure dedicate, non sono card generiche. Eseguire scripts/check-design-system.py: vieta nuovi padding, spacing e raggi numerici nelle schermate, oltre ai font di testo a misura fissa. Eventuali eccezioni devono essere esplicite e motivate nel controllo. Verificare screenshot, contenuti lunghi, entrambi i temi e formato compatto dopo cambi strutturali.

## Verifica e file

Token: Sources/NativeDesign.swift. Primitive/compositi: NativeComponents.swift. Navigazione: NativeNavigation.swift. Catalogo: NativeCategoryCatalog.swift. Contenuti finanziari: NativeFinanceViews.swift. Check stile: scripts/check-design-system.py, eseguito anche in CI. Quattro test catalogo e controllo UI condiviso per categorie/checkbox; suite funzionale esistente conservata. 60 test locali passati; sintassi Swift verificata. Esito Apple e screenshot da registrare dopo la build. I dieci file core di modelli, persistenza e sincronizzazione sono identici alla baseline.

## Checklist — 0.8.1

NativeChecklistRow è il pattern condiviso di Home, Attività ed eventi/attività del Calendario: checkbox44, Body17, metadati13 solo quando presenti, stessa distanza8 tra controllo e testo, apertura separata dal completamento e chevron nel target di apertura. Le routine Home conservano il proprio pulsante a riga intera con stato busy.

Attività usa NativeChecklistListAppearance e NativeChecklistListRow: stesso raggio24, superficie, inset16 e separatori allineati al testo di NativeGroupedCard. Intestazioni Headline come Home, In attesa attenuato. Primo/ultimo elemento definiscono gli angoli del gruppo; completate e comando eliminazione sono un solo gruppo. List conserva swipe e riordino nativi, nessuna conversione in ScrollView o perdita di azioni.

## Riepilogo Home — 0.8.2

Turni descritti per nome, senza orari abituali; gli appuntamenti conservano il proprio orario se presente. NativeTypingSummary rivela il riepilogo in0,65s una volta per avvio del processo, senza replay al cambio scheda o sincronizzazione. Mantiene testo e font completi nel layout, nascondendo soltanto i glifi successivi: nessun salto delle sezioni. Testo accessibile subito; effetto saltato per Reduce Motion e VoiceOver. Cancellazione, uscita e aggiornamento contenuti mostrano subito il testo completo. I token di durata/cadenza sono in NativeDesign.Motion.

Navigazione0.8.2: GlassEffectContainer coordina barra e azione separata su iOS26+. Il vetro della barra non è un unico grande controllo interattivo; il più mantiene il proprio vetro interattivo. Indicatore di selezione unico che scorre su quattro colonne uguali con molla0,30s, feedback di pressione locale; nessuna animazione implicita sul cambio pagina. Geometria fissa e controlli44pt, Reduce Motion rispettato, fallback materiale nativo su sistemi precedenti.

## Revisione build 52 — prevale sulle indicazioni storiche

Accento blu per controlli e completamento, contrasto distinto nei due temi. Superfici scure opache condivise; righe completate con sfondo invariato e testo secondario senza barratura. Attivo/In attesa sono le sole sezioni delle attività. Espansione contestuale sotto la riga; calendario a mesi consecutivi con scroll verticale nativo e controlli persistenti. Motion locale 160 ms per selezioni, 260 ms per layout, disattivato con Riduci movimento. Frequenza dei fotogrammi da misurare su iPhone.

## Requisito GOLDEN-01: proporzione aurea (1,618) in tutta l'app

Richiesto dall'utente il 2026-11-20. Vale per ogni schermata nuova o modificata.

- Dimensioni del testo, spaziature, raggi e pesi seguono la scala aurea, mai valori a occhio. Sito: testo 12/14/16/19/22/26/31/36/42 px, spaziature 4/6/10/16/26/42/68 px, raggi 6/10/16 px, pesi 400 e 650. Usare solo i token (`--fs-*`, `--s*`, `--r-*`).
- Gerarchia: ogni livello è circa 1,618 volte il successivo (esempio: nome 16 px, valore principale 26 px, dettagli 12 px).
- Il peso 650 solo per titolo e valore principale; il resto 400. I pulsanti ereditano 650 per default: i testi secondari dentro schede e chip vanno forzati a 400. Grassetto ovunque è un difetto.
- Nessun valore fuori scala (es. 10,5 px, 20 px, 40 px) senza motivo scritto.
- App iOS: richiesto per tutta l'app, ma entra in conflitto con la regola attuale (scala 4 pt, testi Body 17 e Footnote 13, Dynamic Type). Prima di applicarlo all'app serve la conferma dell'utente su come riconciliarle (META-01). Nel frattempo vale per il sito.
- Verifica: controllo automatico dei valori fuori scala in `web/ui.css` e screenshot prima della consegna.

## Sito: stile PREMIUM-100 (6/12, Nas «applica»)

Tema scuro del sito. Fondo #08090a; schede #0f1011, filo 1px #ffffff12, raggio 10, nessuna ombra; dentro le schede #151618/#1c1d20. Testo su 4 livelli: #f7f8f8 (valori), #d0d6e0 (titoli schede, 14 px peso 500), #8a8f98 (etichette), #62666d (note). Numeri grandi 31 px peso 600, tracking -0,03em, cifre tabulari. Pulsanti d'azione rettangolari 32 px raggio 6, sfondo #ffffff06 e filo #ffffff14; una sola azione piena per pagina (bianca). Barre sottili 4 px e neutre.
REGOLA BORDI (sito, 7/12): niente cornice sulle schede (Apple HIG: si separa per riempimento). Scheda = fondo sfumato #17181b→#131417 + filo di luce in alto + ombra morbida; elementi annidati (pillole, chip, bottoni secondari) = riempimento bianco 4%, senza bordo. Bordo solo su input, focus, selezione (es. giorno di oggi) e separatori di riga. Token: gap 12, padding scheda 16, raggio 16 (annidati 10). Codice: `web/borders100/borders100.css` (inject: `web/inject-borders100.py`, dopo premium100).
REGOLA COLORE: il colore si usa solo se distingue dati (categorie di mappe e grafici, gruppi dello stipendio, macro, turni) o uno stato (verde entrate/ok, rosso errore, ambra attenzione). Superfici, testo, pulsanti, cornici e barra laterale restano neutri. Palette a categorie in ordine fisso: #338ced, #e76624, #00a888, #d28e05, #e24d8b, #0aac23, #9887ef, #eb6263 (validata per contrasto e daltonismo). Turni con i colori dell'app. Codice: `web/premium100/premium100.css`. Nota GOLDEN-01: qui i pesi sono 500/600 invece di 400/650 (approvato con «applica» il 6/12).

COLORE COME UTILITÀ (Nas 6/12 21:30, si aggiunge alla regola colore): anche ciò che chiede attenzione va colorato (ambra #f0a33a avvisi e cose da fare, verde #4cc38a ok, rosso #eb6263 fuori budget); in Dashboard i numeri chiave (budget, calorie) colorati per stato, mai tutto bianco. Voce attiva del menu = colore della sezione.

PROFONDITÀ (6/12 notte, Nas «ok, top»; sostituisce «nessuna ombra»): fondo #0b0c0e; schede con sfumatura verticale leggera, filo di luce in alto (bordo più chiaro sopra), riflesso interno 1px e ombre morbide a strati; hover solleva la scheda; pulsanti con leggera sfumatura; tessere della mappa lucide. Colori dei tipi evento (ET_COLORS) e dei grafici di Statistiche (ST_COLORS) = palette a categorie, non grigi. Macro: proteine #338ced, carbo #d28e05, grassi #e24d8b. Turni nel calendario: fondo al 26% del colore del turno, testo chiaro tinto.

## Finanza/Analisi 2026-12-07
- Barra budget: segno 2 px chiaro al ritmo di oggi, oltre il segno stesso colore di stato scuro a righe. Barre «ora vs media»: media grigia sopra, ora a colore di stato sotto. Analisi ≥1000 px: griglia 12 colonne (6+6, 8+4, riga piena a 3 colonne).
POPUP DI MODIFICA ADMIN (7/12): elenchi di elementi modificabili = griglia di tessere + popup centrato (raggio 20, sfondo scuro 55%, apertura scale .95→1, Esc chiude, «Fatto» in basso a destra). Interruttori a 44×26 in un gruppo con righe separate. Mai riquadri con scorrimento interno per elenchi corti.
CALENDARIO SITO (7/12, strato calendar101): cella con numero in cerchio fisso 24 px (oggi = pieno #f2ba87), turno = barra 22 px larga tutta la cella sotto il numero (sfumatura 62→46% del colore del turno, filo di luce in alto, testo bianco 12/600), cella neutra con tinta 7%, celle 92-118 px; righe 17 px: evento = barra 2 px + fondo 15% del colore Calendario, evento personale = solo icona 18 px del tipo (cerchio ET_COLORS, glifo bianco) a destra nella riga del numero, attività = quadratino ambra; spazio tra celle 4 px in entrambe le direzioni; agenda alta quanto il mese. Telefono: pillola turno a tutta larghezza sotto il numero, eventi come puntini 6 px colorati.
NUTRIZIONE SITO (7/12): colori macro fissi, anche in tema chiaro (#1f6fd1, #a86a00, #c42a6d, #6d58d6): proteine blu, carboidrati ambra, grassi rosa, fibre viola; verde = nell'obiettivo calorie, ambra = oltre. Popup di aggiunta: scheda sopra la pagina, animazione 150 ms da scala .95 (nessun rimbalzo), sul telefono foglio dal basso a 92% dell'altezza, X da 44 px.
- Micronutrienti (sito): .fm-tile ok=--pos, low=--warn, warn=--neg, mid neutro; la barra non è più forzata a bianco dal layer accent.
