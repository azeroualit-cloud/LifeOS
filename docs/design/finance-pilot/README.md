# Pilota offline: Finanza → Andamento per categoria → Nuova spesa

Base: snapshot web verificato (non incluso), SHA256
`465536e3b61d5722906bff88e3778cc2f24468cf1d26f3c269ca8f91baaf785a`.
Nessuna pubblicazione. Questa prova riguarda una sola sezione e riusa l'editor,
il rapporto mensile e la matematica già esistenti. La pagina non va pubblicata
così com'è: prima si valuta il confronto e si prepara l'integrazione nel repo.

Il grafico della categoria più rilevante arriva prima dei dettagli. Importo e
differenza rispetto alla media sono leggibili insieme; gli approfondimenti
restano disponibili, e “Nuova spesa” apre l'editor già in uso.

Dalla cartella del pilota, usando il file HTML autorizzato nel proprio ambiente (non commetterlo):

```sh
python3 pilot.py /path/to/authorized-baseline.html /tmp/lifeos-finance-pilot.html
BASELINE=1 SCREENS=1 node test.cjs /path/to/authorized-baseline.html
SCREENS=1 node test.cjs /tmp/lifeos-finance-pilot.html
```

Le schermate `prima-trend-*.png` e `pilot-trend-*.png` sono render della UI
effettiva con gli stessi dati sintetici e la stessa categoria. Nel Prima la
categoria è stata aperta manualmente; nel Pilota è già selezionata. Le immagini
`*-spesa-*.png` mostrano l'editor dopo la correzione dei campi, prima del
salvataggio. I test bloccano le scritture e gli host esterni; non provano Safari
nativo né consultano o modificano dati reali.
