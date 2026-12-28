import { neon, neonConfig } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createMemberRepository } from './members-repository.js';
import * as schema from './schema.js';

afterEach(() => { vi.restoreAllMocks(); neonConfig.fetchFunction = undefined; });

const expectAtomicClaim = (query: string) => {
  expect(query).toMatch(/^update "members" set "user_id" = \$1, "last_seen_at" = \$2 where /);
  expect(query).toContain('"members"."tenant_id" = $3');
  expect(query).toContain('"members"."email" = $4');
  expect(query).toContain('"members"."user_id" is null');
  expect(query).toContain(' returning ');
};

describe('member claim driver contract', () => {
  it('uses one conditional UPDATE RETURNING with node-postgres and grants nothing for zero rows', async () => {
    const pool = new pg.Pool({ connectionString: 'postgresql://probe:probe@127.0.0.1:1/probe' });
    const driverResult = { rows: [], rowCount: 0, command: 'UPDATE', oid: 0, fields: [] };
    const driverQuery = vi.fn<(query: unknown, values?: unknown[]) => Promise<typeof driverResult>>()
      .mockResolvedValue(driverResult);
    Object.defineProperty(pool, 'query', { value: driverQuery });
    const query = driverQuery;
    try {
      const repo = createMemberRepository(drizzlePg(pool, { schema }));
      expect(await repo.claimUnbound('tenant', 'person@example.com', 'account', '2026-01-01T00:00:00Z')).toBeNull();
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0]?.[0]).toMatchObject({ text: expect.any(String) });
      expectAtomicClaim(z.object({ text: z.string() }).parse(query.mock.calls[0]?.[0]).text);
    } finally { await pool.end(); }
  });

  it('uses one conditional UPDATE RETURNING with neon-http and grants nothing for zero rows', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(JSON.stringify({
      fields: [], rows: [], rowCount: 0, command: 'UPDATE', rowAsArray: true,
    }), { status: 200 }));
    neonConfig.fetchFunction = fetch;
    const repo = createMemberRepository(drizzleNeon(neon('postgresql://probe:probe@example.com/probe'), { schema }));
    expect(await repo.claimUnbound('tenant', 'person@example.com', 'account', '2026-01-01T00:00:00Z')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = fetch.mock.calls[0]?.[1]?.body;
    if (typeof body !== 'string') throw new Error('Expected JSON request');
    const request = z.object({ query: z.string(), params: z.array(z.string()) }).parse(JSON.parse(body));
    expectAtomicClaim(request.query);
    expect(request.params).toEqual(['account', '2026-01-01T00:00:00Z', 'tenant', 'person@example.com']);
  });
});
