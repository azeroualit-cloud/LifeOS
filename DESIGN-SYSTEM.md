# LifeOS app: sistema di design (Grafite, 5/12/2026)

Riferimento: Apple Human Interface Guidelines e "Adopting Liquid Glass". Quando due regole confliggono, vincono target 44 pt e testo minimo iOS. GOLDEN-01 (scala 2, 5, 8, 13, 21, 34) resta per spazi e raggi.

## Grafite (tutte le pagine tranne Dashboard)

- Sfondo nero puro in scuro. Card quasi nere con bordo a filo (1 pt), senza ombra.
- Raggio card e controlli: 13 (prima 21). Un solo raggio per le card.
- Numeri bianchi pieni, grandi; etichette in grigio secondario.
- Icone: glifo sottile (peso light) in un punto solo (LOSymbol e NativeSymbol, token symbolWeight), dentro un quadrato fisso (token iconBox, 24 pt scalato col testo). Mai impostare peso o misura a mano nelle schermate.
- Palette sezioni (Nas 5/12): Dashboard bianco, Attività giallo #f3c84b, Calendario sabbia #f2ba87, Finanza blu #a8c7ff, Salute arancio #ff9f0a, Bloom indaco #8f95ff. Un colore, un significato. Verde Fitia solo per cibo e obiettivo raggiunto. Aperti: colori di "oltre obiettivo", carboidrati e turno Riposo (oggi arancio, come Salute). Colori d'accento: restano quelli con significato. Titoli e icone per sezione (LOSection), colori dei turni, rosso spese e verde entrate solo per la direzione dei soldi, arancio per stati di attenzione. Nessun accento unico: interazione e selezione restano neutre.
- Dashboard: resta ibrida (raggio 21, ombra morbida, niente bordo). Si attiva con l'ambiente nativeHybridStyle, impostato solo in DashboardScreen.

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
