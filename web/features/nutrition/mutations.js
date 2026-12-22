export function expectedDiaryRevision(row) {
  if (!Number.isSafeInteger(row?.revision) || row.revision < 0) {
    throw Error("Versione della voce non disponibile. Riaprila dal diario.");
  }
  return row.revision;
}

export function requireDiaryAcknowledgement(result, field) {
  if (result?.[field] === true) return result;
  if (result?.entry) throw Error("La voce è cambiata su un altro dispositivo. Riaprila dal diario.");
  throw Error("Operazione non confermata dal server. Controlla il diario prima di riprovare.");
}

// Undo is scoped to the exact new row. A malformed receipt or a subsequent
// competing update must not authorize deletion of another server revision.
export function diaryUndoToken(attempt, result) {
  const row = result?.entry;
  if (result?.saved !== true || typeof row?.id !== "string" ||
      row.id.toLowerCase() !== attempt.id.toLowerCase() ||
      row.revision !== 0 || row.modified !== attempt.modified || row.deleted !== false) return null;
  return {id:row.id, revision:row.revision};
}
