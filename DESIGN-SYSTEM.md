# LifeOS app: sistema di design (Grafite, 5/12/2026)

Riferimento: Apple Human Interface Guidelines e "Adopting Liquid Glass". Quando due regole confliggono, vincono target 44 pt e testo minimo iOS. GOLDEN-01 (scala 2, 5, 8, 13, 21, 34) resta per spazi e raggi.

## Grafite (tutte le pagine, Dashboard compresa dal 5/12 sera)

- Sfondo nero puro in scuro. Card con solo riempimento grigio scuro Apple (#1C1C1E), SENZA bordo e senza ombra (IPA 102, Nas 7/12: «Apple non consiglia i bordi»).
- Raggio card e controlli: 13 (prima 21). Un solo raggio per le card.
- Numeri bianchi pieni, grandi; etichette in grigio secondario.
- Icone: glifo sottile (peso light) in un punto solo (LOSymbol e NativeSymbol, token symbolWeight), dentro un quadrato fisso (token iconBox, 24 pt scalato col testo). Mai impostare peso o misura a mano nelle schermate.
- Palette sezioni (Nas 5/12): Dashboard bianco, Attività giallo #f3c84b, Calendario sabbia #f2ba87, Finanza blu #a8c7ff, Salute verde Fitia (titoli schede bianchi, colore solo sull'icona; peso viola), Bloom indaco #8f95ff. Un colore, un significato. Colori d'accento: restano quelli con significato. Titoli e icone per sezione (LOSection), colori dei turni, rosso spese e verde entrate solo per la direzione dei soldi, arancio per stati di attenzione. Nessun accento unico: interazione e selezione restano neutre.
- Dashboard: Grafite come le altre pagine (Nas 5/12 sera). L'ambiente nativeHybridStyle resta disponibile ma non è usato.

## IPA 102 (7/12): allineamento al sito

- Macro con colore proprio come sul sito: proteine blu #338ced, carboidrati ambra #d28e05, grassi rosa #e24d8b, fibre viola #9887ef (chiaro: #1f6fd1, #a86a00, #c42a6d, #6d58d6). Arancio solo se molto oltre l'obiettivo.
- Barra budget: speso pieno fino al segno di oggi (linea bianca = dove dovresti essere oggi), la parte oltre il segno nello stesso colore più scuro e a righe; sotto «oggi: X € · Y € oltre/sotto il ritmo».
- Dove va lo stipendio: interruttore Per area (Casa, Cibo, Spostamenti, Shopping, Abbonamenti, Salute e cura, Tempo libero, Risparmio, Anticipi, Altro) / Per natura (Fisse, Spese di vita, Messo da parte); Libero verde #4cc38a. Colori aree uguali al sito.
- Categorie: 8 aree e voci corte (NativeCategoryTree, uguale al sito ddd7ff0); nel database restano i nomi storici. Il nome del negozio suggerisce la voce finché non la scegli tu.
- Calendario mese (scelta A): numero, barra turno piena sotto (18 pt), una riga fissa con le icone colorate degli eventi personali (max 2 tipi, poi «+N») e i punti degli altri eventi.

## IPA 107 (13/12)

- Grafici a barre di dettaglio (CHART-SCRUB-107): tieni premuto (stessa durata dei grafici di Salute) e trascina; linea verticale grigia sulla barra, le altre barre al 45%; come in Apple Salute il titolo sopra il grafico diventa il giorno («Ven 11 dic») o la settimana («Settimana dal 7 dic») e il numero grande il suo valore; lasciando torna la media. Vibrazione leggera a ogni barra. Solo nel dettaglio, non nelle miniature.

## IPA 106 (13/12)

- Impostazioni > Dati, sezione Fonte dei dati: riga «Apple Salute» come le altre (LabeledContent): «Server · N», «Invio in corso · N», «Server · N · da finire», «In attesa», «Telefono · server da aggiornare». Un problema compare sotto in rosso come gli altri errori della sezione.
- Calendario, Agenda: gli allenamenti di Apple Salute sono righe come le altre (ora | segno sulla linea | attività, sotto «70 min · 5,2 km»), colore healthAccent (arancione), dopo eventi, attività e personali; solo lettura.

## IPA 105 (13/12)

- Calendario, Dipingi, Turni: ogni pillola è una riga sola (pallino + nome), niente orario: Mattina/Pomeriggio/Notte uguali a Riposo/Ferie.
- Calendario, Dipingi, Personali: una fila di chip dei tipi; sotto, solo se il tipo ha risposte, una riga grigia con matita (persone e valori scelti) che riapre il popup. Il popup (foglio) mostra solo «Con chi» e i campi del tipo, «Fatto» in alto.
- Nuovo alimento: «Importa con l'AI» a destra del titolo della sezione Alimento (i campi non si spostano); il foglio Importa ha due sezioni (1. Testo per l'AI con Copia il testo / Copia solo i nomi; 2. Risposta dell'AI con campo da incollare), «Importa» in alto a destra.
- Abitudini: «Nuova abitudine» = riga della lista: «+» nella colonna dei cerchi, testo allineato ai nomi, fondo trasparente, divisore come le altre righe.

## IPA 104 (12/12)

- Calendario, Dipingi: «Annulla» sta a destra del selettore Turni/Personali, nella stessa riga. Nessuna riga solo per Annulla (era lo spazio vuoto sopra Turni/Personali). Con testo molto grande «Oggi» resta in una riga sua.

## Nutrizione in tre schede (7/12, NUTRITION-STATS-103)

- Salute: Oggi, Obiettivi (foglio), Statistiche. Tasti Statistiche (`chart.bar`) e Obiettivi (`target`) bianchi accanto alle frecce della settimana.
- Righe di Statistiche: riempimento `surface`, raggio `cardRadius`, colonna valore `Layout.statsValueColumn`, grafico `Layout.statsSparkHeight`. Titolo colorato solo per peso (viola) e macro (colori macro); calorie e micronutrienti con titolo grigio e barre colorate rispetto all'obiettivo (stesse regole di Oggi).
- Dettaglio: grafico alto `Layout.statsChartHeight`, mese a celle `Layout.statsDayCell`, pillole micronutrienti larghe `Layout.statsPillWidth`. Peso sempre linea.
- Nessun testo di spiegazione o suggerimento nelle schermate.

## Popup e fogli (5/12 sera)

Ogni popup è Grafite: sfondo nero puro, righe quasi nere, grabber visibile, angoli 21. Due strumenti condivisi in DesignSystem/LifeOSDesign.swift: `.loSheet()` sulla radice di ogni sheet (dentro il NavigationStack) e `LOForm` al posto di `Form`. Nessuno sheet nuovo senza uno dei due. Salute usa gli stessi token (healthCanvas = canvas, healthSurface = surface).

## Barra in basso

Massimo 5 voci. Dashboard, Attività, Calendario, Salute sono fisse; Finanza e Bloom si alternano nell'ultimo posto secondo NativeAppLayout. Le azioni vivono in una pillola flottante sopra la barra.

## Token

Tutto in Sources/NativeDesign.swift (colori, spazi, raggi, font) e Sources/DesignSystem/LifeOSDesign.swift (componenti). Le schermate non disegnano colori, raggi o spazi propri. scripts/check-design-system.py lo verifica in CI.

## Checklist per ogni schermata

- Niente spazio sprecato, niente colonne non allineate, niente elementi isolati.
- Su telefono righe una sotto l'altra. Meno tocchi possibile per ogni flusso.
- Target di tocco almeno 44 pt, testo almeno la misura minima iOS, Dynamic Type rispettato.
- Popup e form di aggiunta e modifica con lo stesso stile delle pagine.
- Controllo con screenshot scuro (attuale contro nuovo) e tema chiaro.

## Storia

Il vecchio documento (build 52, raggio 24/20, accento platino) è superato. Per le decisioni precedenti vedi docs/USER-DECISIONS.md.

## Dashboard (7 dicembre 2026)
Nutrizione e Finanza affiancate (HStack, stesse altezze, spazio medium tra le schede); azioni rapide Peso/Alimento/Nuova spesa nella pillola flottante LOFloatingActions. Solo token (screenInset, cardInset, section, radius da NativeSurface).

## 14/12/2026: feedback di Nas, rifinitura «da ingegnere Apple» (da fare, non ancora in codice)

- Calendario e Attività sembrano già Apple; Salute, Dashboard e Finanza no: sospetto il grigio delle schede e il contrasto in alto. Rifinire colori, animazioni e contrasto come un'app di sistema. Approvato da Nas (14/12): si può cambiare il grigio/contrasto delle card #1C1C1E; prima un mockup, poi il codice. Tema chiaro completo di sito e app richiesto (punto 35).
- NON toccare i colori dei turni né la palette già approvata; Nas li ama.
- Le tre icone della pillola azioni (peso = corpo, alimento = mela, spesa = euro) non sono simmetriche: stessa cornice, stesso peso, centrate otticamente.
- Sito: solo una rifinitura leggera, nessun restyle (NO-SITE-RESTYLE-14).
- Animazioni: stile curato come Spotify dove Nas lo ha chiesto (punto 24 del 14/12), con le regole già in vigore (niente bounce, popover da 0.95).
