# Rate spesa: diagnosi del 16 dicembre 2026

Ramo di lavoro: codex/lifeos-109-integration. Il sito ha una storia distinta; questa correzione parte dal modulo realmente online, non dal vecchio web/app.html locale.

## Causa verificata

La scelta vuota della destinazione era trattata come un piano. showSplit inizializzava automaticamente la quota risparmi all intera spesa; scegliendo poi Budget, quel valore restava. splitPlan limita i risparmi a importo meno un centesimo: restava un centesimo complessivo per le rate. Riprodotto con funzioni della pagina online; il DB della sola spesa segnalata conferma la stessa struttura errata. Nessun dato identificativo o backup nel repository.

## Correzione preparata

scripts/fix-expense-split109.py richiede una destinazione non vuota per trattarla come piano e reimposta solo il valore predefinito risparmi quando cambia destinazione. Scelte manuali preservate sulla stessa destinazione. Due sostituzioni esatte, idempotenti; contesti inattesi rifiutati. Non si indeboliscono controlli backend e non si cambia il saldo.

scripts/deploy-expense-split109.py applica la patch alla sola pagina nel Worker lifeos con guardia versione online/ultima caricata, verifica upload e rollback. lifeos-native-test escluso. Nessun workflow di deploy automatico aggiunto. Pubblicazione e correzione dati pendenti META-01.

## Prove

- Fonte live verificata: versione 30b5bcc7-cd0d-4707-a49a-219754fb1e3d, attiva al 100%, coincidente con ultima caricata.
- web/tests/expense-split109.mjs: vecchia pagina 3 regressioni fallite e 1 passata; patch 4/4 passate. Fixture con soli frammenti di codice e dati fittizi.
- Coperti: scelta vuota, budget dopo scelta vuota, piano verso budget, scelta manuale risparmi sulla stessa destinazione, bolletta e conservazione centesimi dispari.
- Patch applicabile al modulo online, due sole sostituzioni pagina; ripetizione idempotente e drift rifiutato. node --check sul Worker trasformato passato.
- Audit Cloudflare della patch in sola lettura passato. Nessun upload, nessuna modifica DB o IPA.

## Passo successivo

Conferma specifica per sito e ripristino della sola politica rate. Prima di scrivere: backup privato, rilettura della riga, aggiornamento condizionale della sola recovery_json; quote sui due mesi richiesti, nessun movimento nuovo. Dopo: rilettura DB e controllo sito. Credenziali e prove private restano fuori dal repository.
