import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The write boundary, enforced.
 *
 * The architecture claim is that a page or a component cannot write to the
 * database: writes go through a server action, which goes through the data
 * access layer, which calls one of six `SECURITY DEFINER` functions. Until now
 * that claim was only a convention in the docs, and a convention is what a
 * hurried commit breaks.
 *
 * These tests are static: they read the source tree. They are deliberately
 * structural rather than import-graph analysis, because the failure mode being
 * guarded against is somebody typing `db.from('theses').update(...)` inside a
 * component — which is one line, obvious in review, and invisible to the type
 * checker because the generated types happily allow it.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const SRC = path.join(ROOT, 'src');

interface Source {
  /** Repository-relative, POSIX separators, so failure messages are portable. */
  path: string;
  source: string;
}

function walk(dir: string, into: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, into);
    else if (/\.(ts|tsx)$/.test(entry)) into.push(full);
  }
  return into;
}

const FILES: Source[] = walk(SRC).map((full) => ({
  path: path.relative(ROOT, full).split(path.sep).join('/'),
  source: readFileSync(full, 'utf8'),
}));

/** Every Supabase method that can change a row. `.select()` is not here. */
const MUTATIONS = /\.(rpc|insert|upsert|update|delete)\s*\(/g;

/** The one module allowed to hold a mutating call, and the one allowed to rpc. */
const THE_ONLY_WRITE_MODULE = 'src/lib/db/theses.ts';

/** Write functions may only be imported by server actions. */
const WRITE_IMPORT_ALLOWED = /^src\/lib\/actions\//;

function isUiFile(file: Source): boolean {
  return file.path.startsWith('src/app/') || file.path.startsWith('src/components/');
}

function isClientComponent(file: Source): boolean {
  const head = file.source.slice(0, 200);
  return /^\s*(?:\/\/.*\n|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(head);
}

/** Pure so it can be tested against synthetic input, not just the real tree. */
function scan(files: Source[]): string[] {
  const violations: string[] = [];

  for (const file of files) {
    const lines = file.source.split('\n');

    // 1. Pages and components never call a mutating method, whatever the client.
    if (isUiFile(file)) {
      lines.forEach((line, index) => {
        MUTATIONS.lastIndex = 0;
        if (MUTATIONS.test(line)) {
          violations.push(
            `${file.path}:${index + 1} UI file calls a mutating method — move it into a server action`,
          );
        }
      });
    }

    // 2. Only the data access layer issues an rpc.
    if (file.path !== THE_ONLY_WRITE_MODULE) {
      lines.forEach((line, index) => {
        if (/\.rpc\s*\(/.test(line)) {
          violations.push(
            `${file.path}:${index + 1} calls .rpc() outside ${THE_ONLY_WRITE_MODULE}`,
          );
        }
      });
    }

    // 3. Only server actions import the write functions directly.
    if (!WRITE_IMPORT_ALLOWED.test(file.path)) {
      if (/from\s+['"]@\/lib\/db\/theses['"]/.test(file.source)) {
        violations.push(`${file.path} imports the write layer directly — go through a server action`);
      }
    }

    // 4. A client component must not import server-only database modules. The
    //    server client reads cookies; importing it into the browser bundle is a
    //    build error at best and a leaked query at worst.
    if (isClientComponent(file)) {
      const forbidden = /from\s+['"]@\/lib\/db\/(server|queries|theses|env)['"]/;
      if (forbidden.test(file.source)) {
        violations.push(`${file.path} is a client component but imports a server-only db module`);
      }
    }

    // 5. `@supabase/supabase-js` is imported for values only through
    //    `src/lib/db/*`, so the client's type parameter is decided in one place.
    //    A type-only import is exempt: it erases at compile time and constructs
    //    nothing, which is why `src/lib/auth.ts` may name `User`.
    if (!file.path.startsWith('src/lib/db/')) {
      const valueImport = /^\s*import\s+(?!type\b)[^;]*from\s+['"]@supabase\/supabase-js['"]/m;
      if (valueImport.test(file.source)) {
        violations.push(`${file.path} imports supabase-js directly — use @/lib/db/*`);
      }
    }

    // 6. No direct Postgres connection in the app. `pg` exists so the e2e seed
    //    helper can write backdated rows as the table owner; that capability must
    //    never be reachable from a request. The dependency is a devDependency
    //    (asserted below), and this keeps it out of `src/` as well.
    if (/^\s*import\s+(?!type\b)[^;]*from\s+['"]pg['"]/m.test(file.source)) {
      violations.push(`${file.path} opens a Postgres connection — that belongs in tests/`);
    }
  }

  return violations;
}

describe('write boundary', () => {
  it('finds no violations in the real source tree', () => {
    expect(scan(FILES)).toEqual([]);
  });

  it('reads a non-trivial number of files', () => {
    // Guards against the walker silently returning nothing, which would make
    // every assertion above pass for the wrong reason.
    expect(FILES.length).toBeGreaterThan(20);
    expect(FILES.some((file) => file.path === THE_ONLY_WRITE_MODULE)).toBe(true);
  });

  it('detects a mutating call inside a component', () => {
    const violations = scan([
      {
        path: 'src/components/domain/cheat.tsx',
        source: "await db.from('theses').update({ claim: 'x' }).eq('id', id);",
      },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('mutating method');
  });

  it('detects an rpc outside the data access layer', () => {
    const violations = scan([
      { path: 'src/app/theses/page.tsx', source: "await db.rpc('submit_thesis', {});" },
    ]);
    // Two findings, both true: a UI file, and an rpc outside the one module.
    expect(violations).toHaveLength(2);
    expect(violations.join('\n')).toContain('outside src/lib/db/theses.ts');
  });

  it('detects a page importing the write layer directly', () => {
    const violations = scan([
      {
        path: 'src/app/theses/page.tsx',
        source: "import { submitThesis } from '@/lib/db/theses';",
      },
    ]);
    expect(violations.join('\n')).toContain('imports the write layer directly');
  });

  it('detects a client component importing the server client', () => {
    const violations = scan([
      {
        path: 'src/components/domain/bad.tsx',
        source: "'use client';\nimport { createServerSupabase } from '@/lib/db/server';",
      },
    ]);
    expect(violations.join('\n')).toContain('server-only db module');
  });

  it('allows the write layer to do what it exists for', () => {
    const violations = scan([
      {
        path: THE_ONLY_WRITE_MODULE,
        source: "export async function f(db: Db) { return db.rpc('submit_thesis', {}); }",
      },
    ]);
    expect(violations).toEqual([]);
  });

  it('allows a type-only import of supabase-js outside the db layer', () => {
    const violations = scan([
      {
        path: 'src/lib/auth.ts',
        source: "import type { User } from '@supabase/supabase-js';",
      },
    ]);
    expect(violations).toEqual([]);
  });

  it('rejects a value import of supabase-js outside the db layer', () => {
    const violations = scan([
      {
        path: 'src/lib/auth.ts',
        source: "import { createClient } from '@supabase/supabase-js';",
      },
    ]);
    expect(violations.join('\n')).toContain('use @/lib/db/*');
  });

  it('rejects a Postgres connection anywhere in the app', () => {
    const violations = scan([
      {
        path: 'src/lib/db/seed.ts',
        source: "import { Client } from 'pg';\nconst client = new Client();",
      },
    ]);
    expect(violations.join('\n')).toContain('belongs in tests/');
  });

  it('keeps the driver used by the seed helper out of runtime dependencies', () => {
    // The seed helper bypasses RLS by connecting as the table owner. That is
    // only safe because it is a test: `pg` must not be installed for production,
    // so a deployed build cannot require it even by accident.
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkg.dependencies?.pg).toBeUndefined();
    expect(pkg.devDependencies?.pg).toBeDefined();
  });
});
