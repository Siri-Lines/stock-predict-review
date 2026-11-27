import type { SupabaseClient } from '@supabase/supabase-js';

import { tradeSchema, type TradeInput } from '@/lib/domain/schemas';

import { toDomainError, type Result } from './errors';
import type { Database } from './types';
import { formatIssues, invalid } from './validation';

type Db = SupabaseClient<Database>;

/**
 * Trades are the one place the app writes to a table instead of a function.
 *
 * That is a deliberate consequence of the schema: `trades` and `thesis_trades`
 * are editable by design (a fill is a fact about the world, not a claim about
 * it), so they carry RLS policies rather than `SECURITY DEFINER` functions.
 * Everything that must never change — theses, events, reviews — stays behind a
 * function. This module exists so the RLS path is still a single named door
 * rather than a query typed into a page.
 */
export async function createTrade(db: Db, input: TradeInput): Promise<Result<string>> {
  const parsed = tradeSchema.safeParse(input);
  if (!parsed.success) return invalid(formatIssues(parsed.error));

  const v = parsed.data;
  const { data, error } = await db
    .from('trades')
    .insert({
      asset_symbol: v.assetSymbol,
      side: v.side,
      quantity: v.quantity,
      price: v.price,
      fees: v.fees,
      currency: v.currency,
      traded_at: v.tradedAt.toISOString(),
      broker: v.broker ?? null,
      notes: v.notes ?? null,
    })
    .select('id')
    .single();

  if (error) return { ok: false, error: toDomainError(error) };

  const tradeId = data.id;
  if (!v.thesisId) return { ok: true, data: tradeId };

  const link = await db
    .from('thesis_trades')
    .insert({ thesis_id: v.thesisId, trade_id: tradeId });

  if (!link.error) return { ok: true, data: tradeId };

  /**
   * The link failed, so there is now a trade the reader did not ask for in the
   * shape they asked for. Reporting failure while leaving the row behind would
   * make a retry create a duplicate, so the trade is removed here — trades are
   * deletable, which is why this compensation is possible at all. If it also
   * fails, the orphan is reported rather than hidden.
   */
  const rollback = await db.from('trades').delete().eq('id', tradeId);
  const linkError = toDomainError(link.error);
  if (rollback.error) {
    return {
      ok: false,
      error: {
        ...linkError,
        message: `${linkError.message} (and the trade ${tradeId} could not be rolled back: ${rollback.error.message})`,
      },
    };
  }

  return { ok: false, error: linkError };
}
