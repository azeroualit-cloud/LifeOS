"""Offline demo of the Bloom form's behavior on a detected conflict."""
from pathlib import Path
import sys

needle = '  const saved = await workerRequest("saveBloomItem", [payload]);\n  const sid = payload.id || saved?.id;'
replacement = '''  if (payload.id) {
    if (!Number.isFinite(orig.modifiedAt) || orig.modifiedAt <= 0) {
      throw new Error("Non posso verificare la versione della nota. La bozza resta qui: copiala prima di riaprire la nota.");
    }
    payload.expectModifiedAt = orig.modifiedAt;
  }
  const saved = await workerRequest("saveBloomItem", [payload]);
  if (saved?.conflict) {
    throw new Error("La nota è cambiata su un altro dispositivo. La bozza resta qui: copiala prima di riaprire la nota.");
  }
  const sid = payload.id || saved?.id;'''

if __name__ == "__main__":
    source, output = map(Path, sys.argv[1:])
    text = source.read_text()
    if text.count(needle) != 1:
        raise ValueError("Unexpected Bloom save handler")
    output.write_text(text.replace(needle, replacement))
