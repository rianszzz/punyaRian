import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const backend = fileURLToPath(new URL('..', import.meta.url));

// Runs the real script from a copy of the backend, so the real migrations/ is never touched.
it('the migration runner refuses a misnamed .sql file before connecting', async () => {
  const copy = await mkdtemp(join(tmpdir(), 'breathsafe-migrate-'));
  try {
    await cp(join(backend, 'src'), join(copy, 'src'), { recursive: true });
    await cp(join(backend, 'package.json'), join(copy, 'package.json'));
    await symlink(join(backend, 'node_modules'), join(copy, 'node_modules'));
    await mkdir(join(copy, 'migrations'));
    await writeFile(join(copy, 'migrations', '001_fine.sql'), 'select 1;');
    await writeFile(join(copy, 'migrations', '3_late.sql'), 'select 1;');
    const run = promisify(execFile)(process.execPath, [join(copy, 'src/db/migrate.js')], {
      env: { DATABASE_URL: 'postgres://u:p@127.0.0.1:1/none' }, // nothing listens there
    });
    await expect(run).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('3_late.sql'),
    });
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}, 30_000);
