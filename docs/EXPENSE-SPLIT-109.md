# Rate spesa: correzione del 16 dicembre 2026

Ramo codex/lifeos-109-integration. Sito e database corretti dopo conferma esplicita EXPENSE-INSTALLMENTS-DEPLOY-20261216. Nessuna IPA, nessun altro Worker modificato.

## Difetto e correzione online

La destinazione vuota era trattata come un piano. showSplit inizializzava automaticamente i risparmi all intera spesa; scegliendo poi Budget, il valore restava. Il limite di splitPlan lasciava un centesimo complessivo per le rate. Riprodotto sulle funzioni della pagina online e confermato nel DB della spesa segnalata.

La patch richiede una destinazione non vuota per trattarla come piano e reimposta solo il valore predefinito risparmi quando cambia destinazione. Scelte manuali preservate sulla stessa destinazione. Due sostituzioni esatte, idempotenti; drift rifiutato. Parte dalla pagina realmente online: non usa il vecchio web/app.html locale.

- Worker sito lifeos: nuova versione attiva al 100% **2b2ba64b-27e0-48fd-a4ed-26a314b09b26**.
- Versione precedente per rollback: 30b5bcc7-cd0d-4707-a49a-219754fb1e3d.
- Codice online confrontato con la patch revisionata: identico normalizzando solo CRLF/LF. Upload verificato dal helper con rollback automatico in caso di errore.
- lifeos-native-test, autenticazione, binding e moduli estranei preservati.

## Riparazione DB e audit

Backup SQL completo privato fuori dal repository, poi confronto con la riga letta durante la diagnosi. Aggiornata condizionalmente una sola recovery_json; quote uguali sui due mesi richiesti, somma uguale alla spesa. Rilettura successiva conferma l aggiornamento e l intero record del movimento identico a prima: nessun nuovo addebito e nessuna modifica al saldo. Nessun identificativo personale o backup pubblicato.

Audit esteso in sola lettura con scripts/audit-expense-split109.py:

- 9 politiche di recupero: nessun altro residuo da un centesimo, importo oltre la spesa o mese duplicato rilevato dopo la riparazione.
- 25 piani, inclusi 6 vecchi piani a rate con importi validi.
- 60 richieste storiche di instradamento: un solo caso storico del difetto, quello corretto. La firma storica resta immutata per idempotenza.
- 32 pagamenti di piano registrati controllati contro il registro movimenti. Una differenza apparente e una quota parziale storica: verificata contro attributed_cents del collegamento esplicito, non alterata. Nessuna altra anomalia rilevata da questi controlli.

Questi controlli verificano questo difetto e gli invarianti descritti; non certificano ogni possibile calcolo finanziario.

## Verifiche e prevenzione

- Vecchia pagina: 3 regressioni fallite e 1 passata nel caso iniziale. Patch: 6/6 test Node passati, compresi budget dopo scelta vuota, piani parzialmente coperti, piano verso budget/risparmi, scelta manuale preservata, bollette e centesimi dispari.
- 7/7 test Python passati: trasformazione protetta/idempotente, drift rifiutato, audit del residuo da un centesimo, quota storica parziale valida e difformita non spiegata rilevata.
- node --check sul Worker trasformato e lifeos check passati; audit live senza scritture prima del deploy, poi verifica versione attiva e sorgente dopo upload.
- Workflow lifeos-expense-split109-check.yml: regressioni automatiche su modifiche pertinenti, senza segreti, deploy, dati reali o IPA. Verificato su GitHub: run [49833287143](https://github.com/azeroualit-cloud/LifeOS/actions/runs/49833287143) passato sul commit dba00a305383281efe7881e0b42f0a29738a8d29 (7 test Python e 6 Node).
- Controllo visivo post-deploy interrotto dal tasto Esc dell utente: nessuna ulteriore automazione browser eseguita. Verifiche DB e codice live effettuate tramite API; non dichiarata una prova UI finale.
