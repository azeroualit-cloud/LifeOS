# LifeOS cloud

Ramo di integrazione iOS `codex/lifeos-109-integration`. Verifica sempre il commit corrente. Il sito ha una cronologia separata. Controlla la versione online prima di preparare qualsiasi deploy. Nessuna credenziale nel repository.

Il codice iOS è in native-next/Sources, le prove in Tests e UITests sotto native-next. Web in web/app.html e web/tests, server in backend. I controlli Apple richiedono macOS su Actions. Un archivio riuscito da solo non certifica la build.

## Uso

Apri il ramo su GitHub, scegli Code > Codespaces e crea uno spazio o riapri quello esistente. Ferma lo spazio a fine lavoro per contenere il consumo. Per Codex Cloud seleziona lo stesso repository e ramo. I due ambienti condividono solo le modifiche salvate su GitHub.

- `python3 scripts/lifeos.py brief` mostra stato e commit.
- `python3 scripts/lifeos.py find "NativeHealth" --area ios` cerca file e righe senza stampare file interi. Per le regole usa `--area docs`. Allarga la ricerca se i risultati sono troncati.
- `python3 scripts/lifeos.py check` controlla il diff locale e il design. Esegui anche i test interessati e la suite prevista prima della release.
- `python3 scripts/lifeos.py ci 49761457538 49770113886 49771511990` usa GitHub CLI autenticata. Mostra solo conteggi, lavori incompleti e passaggi falliti. Un run annullato resta tale anche se ripreso altrove. Confronta gli SHA sorgente. Per attendere un run usa `gh run watch ID --exit-status >/dev/null` e poi leggi il riepilogo. Con il connettore usa fetch_workflow_run_jobs e filtra i log per ID del lavoro fallito.
- Web su richiesta con `cd web && npm ci && npx playwright install chromium && npm test`. Non avviare deploy, build o scritture dati per preparare l'ambiente.
