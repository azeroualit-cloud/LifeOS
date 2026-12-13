/* STATS-HEALTH-108: letture di Salute per Statistiche del sito (passi e allenamenti). Sola lettura: la tabella
   web_health_samples la scrive l'app (backend/bloom-foods, importHealthSamples). Se la tabella non esiste ancora, risposta vuota. */
async function listHealthDays(env, fromDay, toDay) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromDay)) || !re.test(String(toDay))) throw Error("Intervallo di giorni non valido.");
  try {
    const { results } = await env.DB.prepare("SELECT day, type, unit, SUM(value) AS sum, MIN(value) AS min, MAX(value) AS max, COUNT(*) AS count, SUM(CASE WHEN sync_id LIKE 'lifeos-nutrition-%' THEN value ELSE 0 END) AS lifeos FROM web_health_samples WHERE day >= ? AND day <= ? GROUP BY day, type, unit ORDER BY day, type LIMIT 20000").bind(fromDay, toDay).all();
    return { version: 1, days: results };
  } catch (error) {
    if (/no such table/i.test(String(error?.message || error))) return { version: 1, days: [] };
    throw error;
  }
}
