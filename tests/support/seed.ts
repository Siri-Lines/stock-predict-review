import { randomUUID } from 'node:crypto';

import { Client } from 'pg';

import type { RegretField } from '../../src/lib/domain/limits';

import { localEnv } from './local-env';

/**
 * Seeds backdated theses through a **database owner** connection.
 *
 * This exists because two things are true at once:
 *
 * 1. The product forbids a resolve date before tomorrow, so no ordinary path can
 *    produce a thesis whose date has already passed. Without backdating, the
 *    `pending_resolution` status, the overdue banner and the 待结算 filter are
 *    unreachable on a fresh install until a day has gone by — untestable, and
 *    invisible in a screenshot.
 * 2. Theses are immutable and their `submitted_at` is stamped by `now()` inside
 *    `submit_thesis()`, so the public write path cannot backdate anything even
 *    if the form allowed it.
 *
 * **The hash is computed by `thesis_hash()`, in the database.** Not reimplemented
 * here. If this helper produced a hash by any other route, seeded rows would fail
 * `verify_thesis()` and the integrity screen would report the fixture data as
 * tampered — a test helper that fakes the thing under test.
 *
 * **Deliberately outside the production code path.** It lives in `tests/`, it
 * imports `pg` (a devDependency), and `tests/unit/write-boundary.test.ts` asserts
 * that nothing under `src/` imports either. No schema object is created either:
 * the work happens inside a `DO` block against a session-scoped temp table, so
 * there is no function, view or table that a deployed database could even have.
 *
 * Rows cannot be cleaned up afterwards — that is the point of the trigger. The
 * local database grows with every run; `supabase db reset` is the reset.
 */

export type SeedMarket = 'US' | 'CN' | 'CRYPTO' | 'OTHER';

export interface SeedThesis {
  claim: string;
  submittedAt: Date;
  resolveAt: Date;
  assetSymbol?: string;
  market?: SeedMarket;
  /** 1–99, matching the column's check constraint. */
  probability?: number;
  /** Omit to leave the thesis unsettled — that is how `pending_resolution` happens. */
  outcome?: boolean;
  resolvedAt?: Date;
  note?: string;
  /** Mutually exclusive with `outcome`: a thesis ends one way or the other. */
  cancelledAt?: Date;
  cancelReason?: string;
  /** Only the dimensions given are stored; the rest stay null, i.e. "not applicable". */
  review?: Partial<Record<RegretField, number>>;
}

const INSERT_SQL = `
insert into _seed_thesis (
  idx, id, user_id, asset_symbol, market, claim, probability,
  resolve_at, submitted_at, outcome, resolved_at, note, cancelled_at, cancel_reason,
  thesis_regret, timing_regret, position_regret, execution_regret, opportunity_regret
) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
`;

/**
 * The same shape as `submit_thesis`, with two differences: every timestamp is a
 * parameter instead of `now()`, and `content_hash` is computed from the finished
 * row. `insert into public.theses select v.*` is the migration's own idiom — the
 * composite is what lets `thesis_hash()` accept it.
 */
const SEED_SQL = `
do $$
declare
  r record;
  v public.theses;
begin
  for r in select * from _seed_thesis order by idx loop
    v.id                      := r.id;
    v.user_id                 := r.user_id;
    v.asset_symbol            := r.asset_symbol;
    v.market                  := r.market;
    v.claim                   := r.claim;
    v.probability             := r.probability;
    v.resolve_at              := r.resolve_at;
    v.direction               := null;
    v.thesis_text             := r.claim;
    v.bull_case               := null;
    v.bear_case               := null;
    v.invalidation_conditions := '[]'::jsonb;
    v.target_price            := null;
    v.target_currency         := null;
    v.initial_price           := null;
    v.initial_price_source    := null;
    v.initial_price_at        := null;
    v.submitted_at            := r.submitted_at;
    v.content_hash            := 'pending';
    v.content_hash            := public.thesis_hash(v);

    insert into public.theses select v.*;

    insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
    values (v.id, v.user_id, 'created',
            jsonb_build_object('content_hash', v.content_hash), r.submitted_at);

    if r.resolved_at is not null then
      insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
      values (v.id, v.user_id, 'resolved',
              jsonb_build_object('outcome', r.outcome, 'note', r.note), r.resolved_at);

      if r.thesis_regret is not null or r.timing_regret is not null
         or r.position_regret is not null or r.execution_regret is not null
         or r.opportunity_regret is not null then
        insert into public.reviews (
          thesis_id, user_id, thesis_regret, timing_regret, position_regret,
          execution_regret, opportunity_regret, created_at)
        values (v.id, v.user_id, r.thesis_regret, r.timing_regret, r.position_regret,
                r.execution_regret, r.opportunity_regret, r.resolved_at);

        -- The 'reviewed' event is what makes thesis_current say 'reviewed'; the
        -- reviews row alone leaves the derived status at 'resolved'. Seeding one
        -- without the other would produce a row the real write path can never
        -- create — a fixture that disagrees with production about its own state.
        insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
        values (v.id, v.user_id, 'reviewed',
                jsonb_build_object('review_id', (select id from public.reviews where thesis_id = v.id)),
                r.resolved_at);
      end if;
    end if;

    if r.cancelled_at is not null then
      insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
      values (v.id, v.user_id, 'cancelled',
              jsonb_build_object('reason', r.cancel_reason), r.cancelled_at);
    end if;
  end loop;
end $$;
`;

/**
 * Insert backdated theses owned by `email`, and return their ids in order.
 *
 * Owned by the account means owned: the RLS policies treat them as that user's
 * rows, so they appear on the owner's lists and nowhere else.
 */
export async function seedThesesForEmail(email: string, rows: SeedThesis[]): Promise<string[]> {
  if (rows.length === 0) return [];

  const client = new Client({ connectionString: localEnv().dbUrl });
  await client.connect();

  try {
    const owner = await client.query<{ id: string }>('select id from auth.users where email = $1', [
      email,
    ]);
    const userId = owner.rows[0]?.id;
    if (!userId) throw new Error(`seed: no auth.users row for ${email}`);

    await client.query('begin');
    await client.query(`
      create temp table _seed_thesis (
        idx                int primary key,
        id                 uuid not null,
        user_id            uuid not null,
        asset_symbol       text not null,
        market             text not null,
        claim              text not null,
        probability        smallint not null,
        resolve_at         timestamptz not null,
        submitted_at       timestamptz not null,
        outcome            boolean,
        resolved_at        timestamptz,
        note               text,
        cancelled_at       timestamptz,
        cancel_reason      text,
        thesis_regret      smallint,
        timing_regret      smallint,
        position_regret    smallint,
        execution_regret   smallint,
        opportunity_regret smallint
      ) on commit drop
    `);

    const ids: string[] = [];

    for (const [index, row] of rows.entries()) {
      if (row.resolvedAt && row.outcome === undefined) {
        throw new Error(`seed: row ${index} has resolvedAt but no outcome`);
      }
      if (row.review && !row.resolvedAt) {
        throw new Error(`seed: row ${index} has a review but was never resolved`);
      }
      if (row.cancelledAt && row.resolvedAt) {
        throw new Error(`seed: row ${index} is both resolved and cancelled`);
      }

      const id = randomUUID();
      ids.push(id);

      await client.query(INSERT_SQL, [
        index,
        id,
        userId,
        row.assetSymbol ?? 'BTC',
        row.market ?? 'CRYPTO',
        row.claim,
        row.probability ?? 60,
        row.resolveAt,
        row.submittedAt,
        row.outcome ?? null,
        row.resolvedAt ?? null,
        row.note ?? null,
        row.cancelledAt ?? null,
        row.cancelReason ?? null,
        row.review?.thesisRegret ?? null,
        row.review?.timingRegret ?? null,
        row.review?.positionRegret ?? null,
        row.review?.executionRegret ?? null,
        row.review?.opportunityRegret ?? null,
      ]);
    }

    await client.query(SEED_SQL);
    await client.query('commit');
    return ids;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

/** `n` days ago, at the same wall-clock time. */
export function daysAgo(n: number, from: Date = new Date()): Date {
  return new Date(from.getTime() - n * 86_400_000);
}
