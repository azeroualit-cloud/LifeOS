# LifeOS iPhone - checklist per compatibilita e rework
**24/12/2026, audit statico.** Non e un changelog IPA e non una certificazione di compilazione Swift. Nessun file iPhone modificato. La produzione resta invariata.

## Contratti da chiudere prima della migrazione
- [ ] **Categorie Finanza:** sostituire i fallback e liste per nome in NativeCategoryTree102.swift, NativeExpenseGroups.swift e FinanceScreen.swift (risparmio: Assicurazione/Bollo/Manutenzione auto/Dentista/Straordinarie) con ID, ruoli e gruppi forniti dal backend. Preservare categorie custom/archiviate/unknown, rinomina e cambio gruppo senza modificare lo storico. Verificare che un aggiornamento cache non riporti un elenco vecchio.
- [ ] **Utenze/piani:** NativeUtilityCompetence.swift contiene una lista statica di categorie. Usare ruolo utility e contratto quote del backend, mantenendo label come presentazione. Test bolletta ordinaria e collegata al fondo, risparmi e recuperi, quote future e periodi civili, cambio categoria e storico non riscritto.
- [ ] **DTO Finance:** NativeModels.swift / NativeValidation.financeResponse accettano solo budget, committedCurrent, remainingFree numerici; il nuovo backend distingue dato sconosciuto. Versionare il contratto e rendere esplicito unavailable senza trasformarlo in 0. Conservare compatibilita con IPA112 tramite adapter finche installata.
- [ ] **Sync e offline:** NativeStore.swift, NativeOnlineSync.swift, NativeOffline109.swift: ricevute con requestId stabile, retry dopo crash, risposta persa, cambi account/server, token/revisioni, conflitto leggibile. Nessuna auto-applicazione a dati privati non confermati. Le vecchie RPC posizionali o senza token non possono garantire CAS end-to-end.
- [ ] **Bloom:** NativeOnlineSync.swift forza la riscrittura rimuovendo expectModifiedAt se l'orologio locale appare piu recente; sostituire con snapshot/token esplicito e conflitto/draft conservato. Verificare modifiedAt frazionario, tombstone, import vecchio, metadati e allegati locali. Editor strutturato e Markdown coerente con web senza fondere Testo/Appunti.
- [ ] **Eventi personali:** NativePersonal100.swift, NativeActivityEditor.swift: aggiunta rapida come nuovo web, scelta tipo dinamica, campi/custom people, badge e privacy. applyEventOps usa patch per ID ma update senza revision/requestId non garantisce replay tardivo sicuro; usare nuovo contratto CAS/receipt mantenendo Face ID. Rinomina persona atomica nei due documenti, archivia tipo preservando incontri, cancellazione definitiva non deve risorgere.
- [ ] **Calendario/attivita:** stabilita UID attraverso conversione task/incontro, status, ricorrenze e split, timezone Roma/DST, turni, drag e ordinamento. Test interazione tastiera/VoiceOver su iPhone.
- [ ] **Alimentazione:** NativeFoodDiarySync.swift e NativeMicronutrients.swift: un'unica classificazione alimento/integratore, quantita porzione e unita, K1/K2 ed EPA/DHA, tutti 30 micro, zero vs assente, stessi target e percentuali per web/iPhone, peso osso/ricette/cocktail e stack. Aggiungi integratore nel web, leggi e modifica da iPhone, rileggi web, una sola riga. Verificare magnesio/potassio e mancata duplicazione HealthKit.
- [ ] **Salute:** NativeHealthSummary.swift, NativeStats100Screen.swift, NativeNutritionStats.swift: HealthKit autorizzazioni e campioni esterni vs mirror app, sincronizzazione differenziale, TDEE e trend, giorni mancanti, peso/sonno/attivita; niente valori stimati presentati come osservati. Test fisico indispensabile.
- [ ] **Avvisi:** NativeAlerts109.swift: soglie adattive su periodi osservati e ID stabili, niente avviso Benzina falso quando nuovo livello e gia consueto; IF/AND/OR versione condivisa, no ore se dati finanziari hanno solo giorno civile, deduplica e onboarding no spam.
- [ ] **Widget / Siri / Share / app lifecycle:** verifica access token, cache condivisa, background/foreground, offline, reinstallazione, dati privati; app non deve scrivere a un D1 di produzione quando configurata in staging.
- [ ] **Design:** riuso NativeDesign, odometer per cifra, press spring, drag lift, swipe solo quando abbrevia azioni, checkmark dopo conferma, Dynamic Type e Reduce Motion; no shadow decorativa sulle card statiche. Safe area e touch 44pt; categorie/card senza overflow.
- [ ] **Sicurezza:** scope auth per account e dataset; nessun dato sintetico in prod o viceversa; errori privati non loggati; confermare X-LifeOS-Data-Source solo dopo binding verificati.

## File sorgente >500 righe, responsabilita da separare (non auto-split)
- NativeStore.swift (1118): orchestrazione API, state/cache, sync queue, refresh e recovery.
- CalendarScreen.swift (1034): calendario, agenda giornaliera, turni, editor/modal e privacy.
- NativeNutritionStats.swift (782): aggregazione, chart, selettori, UI.
- FinanceScreen.swift (752): overview, lista movimenti, editor/destinazione, validation.
- NativePlansViews.swift (740): lista, detail, quote, fondi, editor pagamento.
- NativeWrappedView.swift (687): rendering/visualizzazioni e navigation.
- NativeMicronutrients.swift (644): definizioni, calcolo, visualizzazione.
- NativeHealthSummary.swift (622): proiezione dati, sezioni e grafica.
- NativeStats100Screen.swift (603): metriche e schermata.
- NativeFoodPicker.swift (602): catalogo, ricerca, porzioni e inserimento.
- TasksScreen.swift (589): liste, categorie, status e drag.
- NativeFoodDiarySync.swift (568): contratto diario, journal, merge e HealthKit.
- NativeAlerts109.swift (551): regole, valutazione, log e UI.
- NativeFinance93.swift (546): proiezione/contratti, UI Finanza.
- NativePersonal100.swift (537): API, privacy, editor dinamico.
- NativeBloomScreen.swift (504): lista, dettaglio, categorie.

## Gate, non percentuale stimata
1. Elencare tutte le RPC effettive e DTO; aggiornare REWORK-1224-NATIVE-AUDIT.json. I 65 nomi letterali sono solo inferiore bound, non copertura completa.
2. Fixture indipendenti sullo stesso dataset sintetico: risultati web/legacy API e test Swift devono coincidere in centesimi/quantita/date, inclusi unknown, concurrency e retry.
3. Separare file senza cambiare interfaccia nativa dove non necessario; ogni modifica deve eliminare duplicazione reale e mantenere test.
4. Xcode build/XCTest sul commit esatto, simulatori e device fisico/HealthKit. Il precedente esito dei test di un altro IPA non dimostra il nuovo sorgente.
5. Staging isolato con rollback dati e compatibility matrix IPA installata, nuova app e sito; rilascio coordinato solo dopo accettazione.

## Gate aggiunti durante porting Nutrizione
- [ ] NativeHub95.swift: la versione attuale continua a inviare il documento con clock client, non token letto. Portare expectedToken/receipt lato iPhone e gestire conflitti espliciti. Se regole dinamiche cambiano, non mostrare target incompatibili finche TDEE/peso verificati non li aggiornano.
- [ ] NativeOnlineSync.swift (syncFoods): saveFood e deleteFood legacy non inviano revisione; oggi un HTTP 409 viene considerato rifiuto e pending viene scartato. Il nuovo stage consente create/import nuovi id e no-op identici, esige token per edit/delete, non risuscita ID cancellati; non rilasciare finche l'app riconosce conflitto, conserva bozza, rilegge catalogo e propone risoluzione esplicita. Import iniziale divergente va riconciliato, non sovrascritto.
- [ ] NativePersonalFoodEditor.swift: stessi unit/basis, capsule/tablet per unita in UI, conversione per100 una sola volta, precisione dei micro e campi sconosciuti. Assenza != zero; `folateMass` nell'app e `folate` in tabella preservano un solo valore. Verificare anche alimento con cocktail/porzione osso, barcode e metadati ignoti; non abilitare dal web porzioni non supportate silenziosamente.
- [ ] TasksScreen.swift / NativeOffline109.swift: categorie, riordino, cancellazioni legacy non includono token/receipt (pending payload senza id). Nuovo stage protegge le scritture; portare categoryToken, taskOrderTokens e activity_revision nel payload e mantenere bozza su conflitto. `saveTask` normalmente si traduce in `saveActivity` quando unifiedActivities=1; non inventare ID per richieste create prive di receipt.
- [ ] NativeHub95.swift: reportDelivered usa fresh.prefix(100), ma marca sent per fresh intero; se >100 perde eventi. Nuovo log atomico e idempotente; correggere app per marcare solo righe confermate, senza invii nel test.
- [ ] NativeActivityEditor.swift: split/delete serie richiedono series_revision/expectedToken e requestId, includere eccezioni fuori mese, mantenere bozza sui conflitti; UI native semplificata ma senza perdere campi. saveActivity legacy non invia sempre token completo; portare API v2.
- [ ] NativeHabitDay.swift / TasksScreen.swift: giorno abitudini 05:00/07:00 dopo notte ora condiviso dal backend; verificare DST fisico, previousChecked, routine_revision, pendingTitle/pendingSchedule/effectiveDay, edit dal prossimo giorno e archivio che non cancella storico. saveRoutine/deleteRoutine old senza requestId/revisione devono essere migrati, non abilitare sovrascritture.
- [ ] FinanceScreen.swift / NativeStore.swift: deleteMovement invia oggi solo row dopo preflight expected110; aggiornare a requestId + catalogRevision + ledgerToken dallo stesso getMovement, non perdere pending offline. Nuovo stage protegge la cancellazione; resume pagamento mantiene cash comprovato e non crea duplicati, casi legacy incompleti richiedono riconciliazione reale.
- [ ] NativeOnlineSync.swift Bloom: save/delete collection richiedono token; initial import deve interpretare rifiuto e non segnare tutto transferred se alcuni record restano divergenti; tag tombstone e merge metadata, preservare file/appunti. Nuovo import stage rifiuta intero chunk in conflitto.

- [ ] NativeSupplementStacks.swift: whole-doc newest-clock-wins attuale e registrazione item per item possono perdere modifiche o salvare stack parziali. Nuovo contratto stage ha token esatto su getSettings, inizializzazione solo senza conflitto e 409 su blind write successiva; preservare pending e merge esplicito, non sovrascrivere bozza al refresh. Portare registrazione atomica con ricevuta e ID/quantita canonici, verificare gli integratori del catalogo built-in e quelli personalizzati; missing ID non deve essere saltato in silenzio.

- [ ] NativeSupplementStacks.swift: usare POST /api/v2/nutrition/stacks/record con token stack + foodTokens esatti, UUID richiesta persistita, data/ora Roma; ritentare stesso comando e non registrare singolarmente. Verificare che due capsule di 35 mg producano 70 mg e altro integratore 105 mg, nessuna scrittura parziale su trigger tardivo, no retry duplicato. Catalogo built-in ID non presenti devono essere migrati, non saltati.

- [ ] NativeAlerts109.swift/NativeHub95.swift: la configurazione alerts v2 ora usa token esatto e proiezione categoria ID, non clock client; conservare bozza su conflitto, leggere token da getSettings, non inviare modifica system (Worker-owned), mantenere tipi/metadati futuri. Regole v1 sono proiettate senza scrivere automaticamente, client risolve categorie archiviate. Verificare che nuovi trigger usino dati canonici e non inviare notifiche finché scheduler/dedup/permessi e casi unknown sono provati.

- [ ] Regole IF / AND / OR: nuovo documento separato alerts-rule-drafts-v1, API drafts/evaluate con token e categoria ID; app iPhone deve integrare lo stesso contratto senza usare campo legacy custom (che e promemoria). Dati mancanti/parziali/stimati unknown, nessun invio, nessuna ora finanza per registro con sola data civile. Solo dopo scheduler/dedup/permessi/collaudo cross-client si puo attivare dispatch.

- [ ] Stime ricorrenti: migrazione additiva 021 conserva baseline, edit per categoria ID e mese efficace, profileRevision+catalogRevision+receipt. Legacy saveEstimate senza precondizioni restituisce 409, aggiornare eventuale UI nativa/rollback. Verificare che budget/overview/analisi su periodo precedente continuino a leggere stessa stima; categoria archiviata può solo azzerare da mese corrente/futuro, fuel escluso da impegni fissi.

- [ ] **Criteri TDEE:** NativeHealthPreferences in NativeNutritionGoals.swift (native-tdee-criteria-93) salva criteria soltanto in UserDefaults, non invia al backend. Causa strutturale di possibili stime diverse. Nuovo /api/v2/health/tdee versione tdee-criteria-v1 usa il medesimo modello di NativeHealthMath su campioni HealthKit sincronizzati, token CAS, assenza/coverage esplicite; adattare iPhone a leggere/salvare questo DTO e migrare preferenze locali senza sovrascrivere una configurazione remota diversa. Verificare anche fallback locale HealthDay (NativeHealthStore) e sincronizzazione misure. Non dichiarare parita dispositivo prima di prove Xcode/HealthKit sullo stesso dataset e criteri.
