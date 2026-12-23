"""Validate the calendar editor's civil clocks before submitting legacy RPCs."""

def patch(page):
    anchor = '            if (values.end_time && !values.start_time)\n              throw Error("Indica anche l\u2019ora di inizio.");'
    if page.count(anchor) != 1:
        raise ValueError('Calendar event clock guard anchor changed')
    return page.replace(anchor, anchor + '''
            if (values.start_time && values.end_time && values.end_time < values.start_time)
              throw Error("L'ora di fine non pu\u00f2 precedere l'ora di inizio.");''')
