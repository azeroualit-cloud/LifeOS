# 50 concetti di layout, posizione e dimensioni (6/12)
Esclusi colori e animazioni. Fonti scritte a memoria da linee guida note (non riaperte una per una oggi): HIG = Apple Human Interface Guidelines, MD3 = Material Design 3, NN/g = Nielsen Norman Group, RUI = Refactoring UI (Wathan/Schoger), LoUX = Laws of UX (Yablonski), WCAG = W3C. Dove ho letto le skill di Emil Kowalski (animate, apple-design, mobile-native) è indicato "EK".

## A. Griglia, spazio, ritmo
1. Scala di spaziature a multipli di 4/8 px e solo quelle (4, 8, 12, 16, 24, 32, 48). Fonte: MD3, RUI.
2. Più spazio fuori da un gruppo che dentro (prossimità). Fonte: Gestalt, LoUX.
3. Griglia a 12 colonne su desktop, 4 su telefono, gutter costante. Fonte: MD3 layout.
4. Margini laterali coerenti in tutte le pagine (16 telefono, 24-32 desktop). Fonte: HIG layout margins.
5. Parti largo, poi stringi: spazio in eccesso è meglio di spazio scarso. Fonte: RUI.
6. Stessa altezza per elementi sulla stessa riga; niente righe sfalsate. Fonte: HIG, RUI.
7. Allinea a sinistra testo e numeri a destra (tabelle). Fonte: NN/g, RUI.
8. Un solo asse di allineamento per colonna: titoli, campi e pulsanti partono dallo stesso bordo. Fonte: Gestalt (continuità).
9. Righe di testo da 45 a 75 caratteri. Fonte: NN/g, Bringhurst.
10. Interlinea 1,4-1,6 per testo, 1,1-1,25 per titoli grandi. Fonte: RUI, WCAG 1.4.12.

## B. Gerarchia e densità
11. Una sola azione primaria per schermata, le altre più deboli. Fonte: HIG, MD3.
12. Gerarchia con dimensione e peso, non solo colore. Fonte: RUI.
13. Etichette secondarie piccole e tenui, valori grandi (numero prima, unità dopo). Fonte: RUI.
14. Max 5-7 elementi di pari livello in un gruppo (Hick/Miller, con cautela sul 7). Fonte: LoUX.
15. Rivelazione progressiva: dettagli dietro ⓘ o "Altro", non tutti insieme. Fonte: NN/g.
16. Densità scelta per compito: tabelle fitte per consultare, aria per inserire. Fonte: MD3 density.
17. Niente schede dentro schede dentro schede: massimo due livelli di contenitore. Fonte: RUI.
18. Separare con spazio prima che con linee; linee solo se servono. Fonte: RUI.
19. Pareggia le altezze delle schede nella stessa riga (stretch). Fonte: Gestalt (simmetria), richiesta di Nas.
20. Evita elementi isolati: riempi o raggruppa. Fonte: Gestalt (chiusura), richiesta di Nas.

## C. Pulsanti: posizione e misura
21. Bersaglio minimo 44x44 pt (HIG), 48 dp (MD3); desktop almeno 32 px. Fonte: HIG, MD3, WCAG 2.5.8 (minimo 24 px).
22. Distanza tra bersagli almeno 8 px. Fonte: MD3, WCAG 2.5.8.
23. Azione principale sempre nello stesso punto (in basso a destra del popup). Fonte: NN/g, Fitts.
24. Su telefono l'azione frequente sta in basso, nella zona del pollice. Fonte: Hoober (thumb zone), HIG.
25. Pulsante primario largo quanto il contenuto su telefono (a tutta larghezza), compatto su desktop. Fonte: MD3.
26. Annulla a sinistra di Salva, ordine identico ovunque. Fonte: HIG, NN/g.
27. Azione distruttiva staccata dalle altre e mai preselezionata. Fonte: HIG, EK (break-ui).
28. Il bottone "+" sempre nello stesso angolo in alto a destra della pagina. Fonte: coerenza, Jakob (LoUX).
29. Icone senza testo solo se universali; il resto con etichetta. Fonte: NN/g.
30. Estendi l'area cliccabile all'intera riga o scheda, non solo al testo. Fonte: Fitts (LoUX).

## D. Navigazione e struttura
31. Navigazione stabile: stesse voci, stesso ordine, stessa posizione. Fonte: Jakob, NN/g.
32. Barra in basso su telefono con 3-5 voci; il resto in "Altro". Fonte: HIG tab bar, MD3 navigation bar.
33. Barra laterale su desktop, retraibile, con voce attiva evidente. Fonte: MD3 navigation rail.
34. Titolo di pagina, azioni e filtri in un'unica fascia di testa. Fonte: HIG navigation bar.
35. Breadcrumb o "Indietro" sempre nel punto in alto a sinistra. Fonte: HIG.
36. Max 3 livelli di profondità; ogni funzione raggiungibile in 2-3 tocchi. Fonte: NN/g.
37. Filtri vicino ai risultati che modificano, non lontani. Fonte: Gestalt (prossimità).
38. Ricerca visibile dove ci sono molte voci (Bloom, Movimenti). Fonte: NN/g.

## E. Form e popup
39. Etichetta sopra il campo, non dentro come placeholder. Fonte: NN/g, Wroblewski.
40. Una colonna per i form su telefono; due colonne solo per campi correlati corti (data/ora). Fonte: NN/g, Baymard.
41. Larghezza del campo proporzionale al dato atteso (importo corto, descrizione lunga). Fonte: Baymard.
42. Popup: larghezza 480-640 px desktop, foglio dal basso su telefono con maniglia. Fonte: HIG sheets, MD3 bottom sheet.
43. Barra azioni fissa in fondo al popup, contenuto che scorre sopra. Fonte: MD3 dialogs.
44. Campo principale già a fuoco; tastiera giusta (numerica per importi). Fonte: HIG, NN/g.
45. Valori predefiniti sensati (oggi, ultima categoria) per ridurre i passaggi. Fonte: NN/g, Hick.

## F. Responsive e contenuto
46. Breakpoint per contenuto: compatta <600, media 600-840, estesa >840 px. Fonte: MD3 window size classes.
47. Su telefono le colonne diventano righe una sotto l'altra, ordine per importanza. Fonte: MD3, richiesta di Nas.
48. Rispetta le aree sicure (notch, barra home) e non mettere azioni sotto la barra. Fonte: HIG safe areas.
49. Stati vuoti con spiegazione e azione, caricamento con scheletro della stessa forma. Fonte: NN/g, Material.
50. Tabelle larghe: colonna chiave fissa e scorrimento orizzontale, mai testo tagliato senza indizio. Fonte: NN/g, MD3 data tables.

## Da applicare (priorità)
Prima: 11, 19-20, 21-23, 26-28, 30, 32, 40, 43, 47. Poi pagina per pagina con prima/dopo.
