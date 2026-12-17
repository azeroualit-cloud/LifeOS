# Strumenti web LifeOS

17 dicembre 2026 · WEB-SUITE-1217 e WEB-PUBLISH-1217. Versione web be8e83f9-7b5e-462a-86d1-78181b7db806 al 100%. Nessuna modifica al servizio iPhone o allo schema D1.

## Utilizzo

- Aprire Cerca oppure premere Ctrl K o Cmd K. Le frecce e Invio selezionano un risultato. La ricerca usa quanto già caricato. Il pulsante di estensione aggiunge Bloom, catalogo alimenti e movimenti dal primo del mese a oggi. Per altri periodi caricare prima l’intervallo in Movimenti.
- Movimenti usa la data effettiva, estremi inclusi, e legge pagine da 1000 righe. Esporta CSV comprende tutte le righe caricate anche senza selezione. Il file contiene dati personali. Conservarlo in privato.
- Scegliere una categoria per un massimo di 100 spese classificate. Conferma esplicita, controllo dei valori precedenti e aggiornamento unico. Se una riga non corrisponde nessuna viene modificata. Dopo una risposta incerta controllare prima di riprovare. Cronologia è limitata alla scheda corrente, registra le operazioni supportate e permette di annullare la riclassificazione in gruppo finché i dati coincidono.
- Agenda riunisce turni, attività, scadenze, appuntamenti, abitudini e pagamenti. Mostra separatamente rate e quote che hanno solo un mese di riferimento. Le quattro schede della home usano i dati già caricati. Le onde sono decorative.
- Diagnostica mostra errori recenti, attese e traffico risparmiato prima della compressione. Le righe D1 riguardano intervalli, turni e modifica multipla misurati nella scheda. Per il totale giornaliero aggregato usare scripts/d1-usage110.py con accesso Cloudflare autorizzato.

## Sincronizzazione e limiti

Il browser usa IndexedDB per le letture supportate di Finanza, calendario, salute, catalogo, diario e Bloom. Le risposte identiche non vengono ritrasmesse. Se cambiano, le sezioni grandi invariate possono essere ricostruite in locale e verificate tramite SHA-256. Il confronto richiede comunque il calcolo della risposta per le aree prive di revisioni affidabili. Nessun nuovo trigger. Wrapped e Statistiche richiedono i soli turni per intervallo al posto dei calendari mensili. Il risparmio D1 giornaliero è da misurare.

Consultazione offline limitata a pagina aperta, sessione verificata e dati presenti. Nessuna estensione delle scritture offline alle modifiche multiple. Nessuna copia di sicurezza né avvio completo senza rete.

## Riproduzione

scripts/web-desk.py applica la trasformazione dopo scripts/web-month-reads.py al modulo privato con impronta controllata. Usare --audit per il confronto prima della pubblicazione, mai come verifica di un modulo già trasformato. SHA256 pubblicato 0dd0d6c656c90aab18db3c9286d93b059eef9edcdfbf2f2aa8f86aa6604bf970.

Passare la pagina HTML estratta privatamente a node web/tests/desk.mjs, diary-web110.mjs e food-portions110.mjs. Per il collaudo browser iniettare web/tests/desk-browser.js prima degli script esclusivamente su 127.0.0.1 in un profilo temporaneo isolato. Il test intercetta le richieste con dati sintetici e restituisce /pass oppure /fail al server locale. Chrome desktop e finestra stretta superati, nessun dispositivo fisico collaudato. Verificati i piani delle due SELECT su D1 senza letture di righe personali. Modifiche e conflitti collaudati esclusivamente in SQLite locale.
