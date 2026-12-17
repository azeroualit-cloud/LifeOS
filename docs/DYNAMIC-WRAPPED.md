# Wrapped e report dinamici

## Stato web del 17 dicembre 2026

Il modulo del sito lifeos è stato verificato dopo la pubblicazione, versione d853d80b-b6f8-45ea-82af-298023f7da0b al 100%, SHA256 52e81ede26899a5230ffd80dd7bcd04db989680c8259ec144b73963a9b4f7a8d. Servizio iPhone invariato.

Il sito usa web/wrapped.js per i dati e i grafici, web/wrapped-player.js per il lettore e web/wrapped-player.css in uno Shadow DOM isolato. I controlli permettono di scegliere il periodo, aggiornare i dati, tornare indietro, fermarsi e scegliere 4, 6,5 o 10 secondi per scheda. Durata salvata sul singolo dispositivo. Statistiche propone l’anno corrente. In gennaio la Dashboard propone il consuntivo di dicembre dell’anno appena terminato. Nessun aggiornamento richiesto al cambio di anno.

Le letture mancanti bloccano la storia con un messaggio e un comando di aggiornamento. Il lettore rilegge all’apertura e in seguito ai salvataggi segnalati dal sito, anche tramite la notifica di altra scheda. La notifica contiene solo un orario. Per modifiche da altri dispositivi usare Aggiorna o riaprire. Nessun controllo continuo del database. La schermata finale non ridisegna i grafici in ciclo. Gli anelli del cibo sono proporzionali al massimo settimanale. Per le spese si usano solo movimenti negativi classificati Spesa. Il filtro dei report non modifica esportazioni, saldo o storico originale.

## Verifica riproducibile

- scripts/wrapped-dynamic.py installa gli asset partendo dal modulo privato pubblicato da scripts/wrapped-spending.py. Per riprodurre la versione intermedia usare il checkout 82ccc73. scripts/web-reports.py applica la revisione successiva alla versione intermedia verificata. I sorgenti privati e gli archivi utente non fanno parte del repository.
- web/tests/rome-dates.cjs confronta HTML precedente e finale su 3000 coppie di date e orari e sulle conversioni del cambio d’ora. Una misura locale Node su Windows ha richiesto 375 ms prima e 12 ms dopo. Il tempo complessivo percepito non è stato misurato.
- web/tests/report-payday.cjs confronta versione intermedia e finale. Sei richieste Finanza diventano una nel controllo dati. Per un periodo di 365 giorni si passa da 13140 classificazioni per settimana a 78 con gli stessi gruppi. Sono operazioni locali, non righe D1.
- web/tests/wrapped-browser.js si esegue in Chrome su loopback con il trasporto simulato di desk-browser.js. Prova cambio anno, 29 febbraio, importo modificato, aggiornamento, durata, pausa, ripresa, indietro, settimana, errore e chiusura durante la lettura. Eseguito anche il controllo di regressione desktop e dei report. Nessun dato personale nei test.
- Restano da misurare su dispositivi reali tempi di avvio, scorrimento e consumo giornaliero. Questi interventi non costituiscono un audit completo di ogni schermata.

## iPhone

Il codice Swift richiede una futura IPA per raggiungere il dispositivo. Dopo l’installazione, periodi, importi, grafici e durata sono determinati a runtime. Nessun download di codice eseguibile. Il servizio esistente restituisce il mese richiesto e i due adiacenti. Wrapped e Statistiche chiedono un mese centrale ogni tre, deduplicano per giorno e rispettano il periodo scelto. Il diario invia la cronologia in lotti da 200 e rimuove dalla coda le versioni elaborate, conservando gli aggiornamenti arrivati durante l’invio. Il collaudo al simulatore resta distinto dall’accettazione su iPhone.
