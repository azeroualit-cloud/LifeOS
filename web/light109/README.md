# LIGHT-109: tema chiaro completo del sito

Gli strati del tema scuro premium (p1grafite100, ux100, premium100, borders100, calendar101) valgono solo con
`html:not([data-theme=light])`: in chiaro il sito tornava allo stile vecchio (turni grigi, niente colori di stato).
`make_light.py` genera lo strato `lifeos-light109-css` (in fondo a `<body>`) con le stesse regole per
`html[data-theme=light]`: grigi invertiti (sfondo #f2f2f7, schede bianche, testo #1d1d1f), veli bianchi -> veli neri,
ombre più leggere, colori di stato e sezione nei valori chiari dell'app, turni con LifeOSShiftPalette chiara.
Il tema scuro non cambia (confronto pixel identico).

    python3 web/light109/make_light.py web/app.html web/app.html.new && mv web/app.html.new web/app.html

Va lanciato sull'app.html del ramo del sito online (claude/site-sq8hld), una volta sola (si ferma se lo strato c'è già).
