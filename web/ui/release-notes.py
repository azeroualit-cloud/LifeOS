"""Version-scoped release notes for the verified web maximum candidate.

The guarded offline artifact must not display or consume the release. The
release artifact is eligible after the normal lifeos:ready event; the external
publisher still must verify the exact artifact and paired service gates.
"""
import json

RELEASE_ID = "web-ui-2026-12-23-webmax-17d9ce0"
NOTES = (
    dict(title="Diario più leggibile", copy="Le calorie e i macro hanno più spazio utile; puoi aprire tutti i 30 micronutrienti. Nei numeri animati scorrono soltanto le cifre che cambiano.",
         demo=["Macro", "30 micronutrienti", "124,50 → 124,70"]),
    dict(title="Inserimenti senza ripetizioni", copy="Se manca una conferma, ripetere lo stesso inserimento dopo aver ricaricato la scheda verifica le voci già registrate senza reinviarle. Quelle incerte restano da controllare.",
         demo=["2 voci", "→", "2 voci"]),
    dict(title="Finanza con dati verificabili", copy="Scegli gruppo e categoria nei trend. Le medie distinguono i mesi senza dati dai valori a zero: niente importi inventati.",
         demo=["0 €", "≠", "Dato assente"]),
    dict(title="Note più facili da scrivere", copy="Più spazio per il testo, appunti separati e anteprima Markdown. Se viene rilevata una modifica più recente, la bozza resta disponibile.",
         demo=["Testo", "Dettagli", "Anteprima"]),
    dict(title="Controlli e calendario coerenti", copy="I comandi principali sono più comodi da toccare e i badge del calendario seguono una grafica comune. Gli orari personali invertiti vengono rifiutati.",
         demo=["09:30 → 10:00", "44 px"]),
)


def patch(page):
    old = 'const releaseId = "web-ui-2026-12-20";'
    if page.count(old) != 1:
        raise ValueError("Unexpected release notes version")
    start = page.index("const notes = [", page.index(old))
    end = page.index('const dialog = document.getElementById("os-release")', start)
    # This is the same offline guard required by the site build. Keep the
    # dialog markup for deterministic layout/test inspection, never show it.
    eligible = "connect-src 'none'" not in page
    page = (page[:start].replace(old, f'const releaseId = "{RELEASE_ID}";')
            + "const releaseEligible = " + json.dumps(eligible) + ";\n        "
            + "const notes = " + json.dumps(NOTES, ensure_ascii=False) + ";\n        "
            + page[end:])
    guard = "if (presented || seen() || document.visibilityState"
    if page.count(guard) != 1:
        raise ValueError("Unexpected presentation gate")
    return page.replace(guard, "if (!releaseEligible || presented || seen() || document.visibilityState", 1)
