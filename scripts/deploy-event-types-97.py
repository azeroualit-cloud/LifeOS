"""EVENT-TYPES-CUSTOM-97 on both Workers (DEPLOY-WORKERS-93).

1. New settings key «event-types» (user-defined event types, shared labels and people), server only like «private-log».
2. «private-log» (now the personal events, with type, people, fields and labels) may grow to 400 000 characters;
   every other setting keeps the 64 000 limit.
The settings module is the closest module reachable from the entry that holds HUB_KEYS; each fragment must be found
exactly once there, otherwise nothing is written. Upload verified with rollback (shared helper). Never logs source.
"""
from pathlib import Path
import importlib.util, posixpath, re

MARKER = '// LIFEOS_EVENT_TYPES_97'
KEYS_RE = re.compile(r'const HUB_KEYS = \[([^\]]*)"app-layout"\];')
SIZE_OLD = 'if (text.length > 64000) throw Error("Impostazioni troppo grandi.");'
SIZE_NEW = 'if (text.length > (k === "private-log" ? 400000 : 64000)) throw Error("Impostazioni troppo grandi."); ' + MARKER


def transform(source):
    if MARKER in source:
        if '"event-types"' in source and SIZE_NEW in source:
            print('EVENT_TYPES_CHECK already=1')
            return source
        raise RuntimeError('Tipi di evento incompleti; nessuna scrittura.')
    keys = list(KEYS_RE.finditer(source))
    counts = {'keys': len(keys), 'size': source.count(SIZE_OLD)}
    print('EVENT_TYPES_CHECK ' + ' '.join('%s=%d' % kv for kv in counts.items()))
    if any(v != 1 for v in counts.values()):
        raise RuntimeError('Modulo delle impostazioni non riconosciuto; nessuna scrittura.')
    m = keys[0]
    source = source[:m.start()] + 'const HUB_KEYS = [' + m.group(1) + '"app-layout", "event-types"];' + source[m.end():]
    return source.replace(SIZE_OLD, SIZE_NEW, 1)


def settings_module(entry, parts):
    sources = {name: data.decode('utf-8', 'ignore') for name, kind, data in parts if 'source-map' not in kind and not name.endswith('.map')}
    distances, queue = {entry: 0}, [entry]
    while queue:
        name = queue.pop(0)
        for target in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''', sources.get(name, '')):
            resolved = posixpath.normpath(posixpath.join(posixpath.dirname(name), target)) if target.startswith('.') else target
            if resolved in sources and resolved not in distances:
                distances[resolved] = distances[name] + 1; queue.append(resolved)
    holders = [name for name in distances if 'const HUB_KEYS = [' in sources.get(name, '')]
    print('EVENT_TYPES_MODULES all=%d reachable=%d' % (sum('const HUB_KEYS = [' in d for d in sources.values()), len(holders)))
    if holders:
        closest = min(distances[name] for name in holders)
        holders = [name for name in holders if distances[name] == closest]
    if len(holders) != 1:
        raise RuntimeError('Modulo delle impostazioni non univoco (%d); nessuna scrittura.' % len(holders))
    return holders[0]


if __name__ == '__main__':
    spec = importlib.util.spec_from_file_location('deployment', Path(__file__).with_name('deploy-unified-activities.py'))
    deployment = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(deployment)
    deployment.transform = transform
    deployment.active_module = settings_module
    try:
        deployment.main(label='EVENT_TYPES_97_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Tipi di evento::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
