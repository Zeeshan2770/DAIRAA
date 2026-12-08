#!/usr/bin/env bash
# Writes src/content/migrations.json: the migration file names (no SQL) so the Database workspace can compare them with what the project reports as applied.
cd "$(dirname "$0")/.."
python3 - <<'PY'
import json, os, re
names = sorted(f[:-4] for f in os.listdir('supabase/migrations') if f.endswith('.sql'))
out = [{'version': n.split('_')[0], 'name': n} for n in names if re.match(r'^\d{4}_', n)]
open('src/content/migrations.json', 'w').write(json.dumps(out, indent=1) + '\n')
print(len(out), 'migrations in manifest')
PY
