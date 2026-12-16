# LifeOS — manuale di passaggio (14/12/2026)

Per chi riprende il lavoro (anche un'altra IA). Leggere prima `AGENTS.md`, poi `docs/STATUS.md` (le prime righe sono le più recenti) e `docs/USER-DECISIONS.md` (in fondo le ultime decisioni). Questo file è la mappa breve; i dettagli stanno lì.

## Cos'è
App iPhone personale di Nas (Salute/Nutrizione, Attività, Calendario, Finanza, Dashboard, Bloom) più un sito web. Sorgenti app in `native-next/` (SwiftUI), sito in `web/app.html`, backend dei Worker in `backend/`. Repo pubblico: github.com/azeroualit-cloud/LifeOS. Nas lavora da PC Windows, nessun Mac: ogni compilazione e test Swift girano solo in GitHub Actions (macOS).

## Rami attivi (verificati sul repo il 14/12)
- App: `claude/project-thread-wm24qc` = IPA 108 (commit 1b1ce18). Catena: 103 esse79 → 104 gchu7g → 105 lk3nls → 106/107 j6jcpp → 108 wm24qc. La prossima IPA parte da qui.
- Sito: `claude/site-sq8hld` (13f0107), sopra `claude/project-thread-xoia3p` (cibi, 66c4f7d). È il ramo online e la base del prossimo deploy del sito. Il vecchio `jykir6` (rework) non contiene gli ultimi cambi.
- `main` e i rami `codex/*` sono vecchi (build 93-97): non usarli come base.
- I thread/sessioni possono pushare solo sui propri rami `claude/...`; la sessione di coordinamento unisce.

## Compilare l'IPA (GitHub Actions)
1. Copiare l'ultimo workflow `.github/workflows/lifeos-ipa108.yml` in `lifeos-ipa<N>.yml`; cambiare nome, ramo del trigger, versione e numero build (sempre nuovo a ogni IPA; versione corrente 0.10.45 build 108).
2. Il push che tocca quel file avvia: 8 shard in parallelo su macOS (compilazione, test unitari e UI), archivio IPA non firmata, cancello del contratto app-server (`scripts/audit-app-contract.py`). Pubblica solo se esiste `.github/ipa<N>-publish` e tutto è verde.
3. Seguire la CI fino in fondo (i thread tendono a fermarsi dopo il lancio). Se un solo shard cade per il runner, rilanciare solo quello.
4. La Release si crea con `lifeos-ipa<N>-publish.yml` dal run verde, senza ricompilare. Il link da dare a Nas è diretto e finisce in `.ipa` (serve per firmarla): `https://github.com/azeroualit-cloud/LifeOS/releases/download/build-<N>/LifeOS-<N>.ipa` (esempio: build-108/LifeOS-108.ipa).
5. Screenshot prima/dopo: `lifeos-ipa<N>-shots.yml` su rami `claude/ipa<N>-shots-*`. Nas vuole vederli prima di ogni IPA.
6. Regola IPA-GATE-01: nessuna IPA senza richiesta esplicita di Nas. Dichiarare sempre cosa contiene la build.

## Pubblicare i Worker (Cloudflare, da GitHub Actions)
- Due Worker: `lifeos` (sito, con D1) e `lifeos-native-test` (server dell'app; il nome è storico, NON rinominare). Account Cloudflare `1728c3b1b852eb6285646842db7256de`.
- Segreto GitHub `CLOUDFLARE_API_TOKEN`: chiave di account senza scadenza (Workers Edit + D1 Edit). Verifica con `/accounts/<id>/tokens/verify` (`/user/tokens/verify` dà 401, normale). Prova in sola lettura: `lifeos-cloudflare-token-check.yml`. Non serve più il PC di Nas né Remote Control.
- Deploy sito: workflow dedicato che parte con un push che modifica il file del workflow (ultimo: `lifeos-site-health-deploy108.yml` su `claude/site-sq8hld`, script `scripts/deploy-site-93.py` e `deploy-site-health-108.py`, con guardia sulla pagina online e rollback). Deploy server app: `lifeos-health-sync-deploy106.yml` e simili (script `scripts/deploy-bloom-foods-93.py`).
- Prima di un deploy: gli script confrontano la versione online con l'ultima caricata (DEPLOY-BASE-108). Attenzione: `/workers/scripts/<nome>/content/v2` restituisce l'ultima versione CARICATA, non quella online.
- Ritorno indietro: `lifeos-native-rollback.yml` (app) o `npx wrangler rollback <id versione> --name lifeos` (sito). Versioni attuali: app de732901 (rollback precedente 2b8786a5), sito: vedere prima riga di STATUS sul ramo sito (precedente de32e0d4-c98d-4190-a377-faa4e2e79025).
- Un push che avvia un deploy può essere bloccato dall'auto mode finché Nas non approva: chiedere, non aggirare.

## D1 (database)
Database D1 del sito/app (cibi, diario, finanza, eventi, Salute in `web_health_samples`). Operazioni sul D1: backup prima, modifiche con script in `scripts/`, mai scritture senza ok di Nas. `web_foods_tombstone` propaga le cancellazioni dei cibi all'app; i cibi `base-*` non si cancellano dal server. Le righe di `web_health_samples` con sync_id `lifeos-nutrition-…` sono copie dei pasti del diario: non sommarle a `web_food_diary`.

## Regole di Nas (sintesi)
- Rispondere in italiano, colloquiale, secco; risposte brevissime, parole semplici, con stima dei tempi. Niente gergo.
- Decisioni: META-01 (conflitto con regola ACTIVE = chiedere prima) e META-02 (aggiornare STATUS, USER-DECISIONS, DESIGN-SYSTEM in tempo reale e pushare). Il lavoro già approvato parte subito, senza un «via» per pezzo. MAI rinviare una modifica approvata a un'IPA successiva senza che lo dica lui.
- Una modifica alla volta, build sempre con numero nuovo. Niente deploy di dati reali senza ok.
- Design: odia spazio sprecato, asimmetrie, elementi isolati, colonne non allineate; telefono = righe una sotto l'altra; barra in basso max 5 icone; pochi clic. Colore come utilità (avvisi, stati, categorie), non decorazione. Non toccare i colori dei turni. Dettagli in `DESIGN-SYSTEM.md`.
- Apple Salute: l'app mostra 1 a 1 quello che c'è in Salute, anche da altre app; decide solo Nas cosa cancellare. Niente grasso corporeo, calorie attive, sonno, battito.
- La build 78 fu rifiutata da Nas nonostante i test verdi: CI verde non è accettazione. Niente test su iPhone possibile qui: dirlo sempre.
- Repo pubblico: mai metterci backup, credenziali o dati personali.

## Aperto al 14/12
Vedere la prima voce di `docs/STATUS.md` («14 dicembre sera, piano di Nas») e la sezione 14/12 di `docs/USER-DECISIONS.md`.
