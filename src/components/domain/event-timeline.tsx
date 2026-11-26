import type { ThesisEvent } from '@/lib/db/queries';
import type { Json } from '@/lib/db/types';
import { formatDateTime, formatProbability } from '@/lib/format';
import { EVENT_LABELS, UI } from '@/lib/i18n/strings';

/**
 * The event log, rendered in insertion order.
 *
 * `payload` is jsonb, so every field is unknown until checked. The helper below
 * is the only reader: a missing key renders nothing, and a wrong type is ignored
 * rather than thrown — one malformed historical payload must not take down the
 * page that exists to show it.
 */

function text(payload: Record<string, Json | undefined>, key: string): string | null {
  const value = payload[key];
  if (typeof value === 'string' && value.trim().length > 0) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function probability(payload: Record<string, Json | undefined>, key: string): string | null {
  const value = payload[key];
  return typeof value === 'number' ? formatProbability(value) : null;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <p className="mt-1 text-xs text-text-muted">
      <span className="text-text-faint">{label}：</span>
      {value}
    </p>
  );
}

function EventBody({ event }: { event: ThesisEvent }) {
  switch (event.eventType) {
    case 'created': {
      const hash = text(event.payload, 'content_hash');
      return hash ? <Row label="内容哈希" value={`${hash.slice(0, 16)}…`} /> : null;
    }
    case 'updated': {
      const update = text(event.payload, 'update_text');
      const next = probability(event.payload, 'new_probability');
      const reason = text(event.payload, 'reason');
      return (
        <>
          {update ? <p className="mt-1 whitespace-pre-wrap text-sm text-text">{update}</p> : null}
          {next ? <Row label={UI.detail.newProbability} value={next} /> : null}
          {reason ? <Row label={UI.detail.reason} value={reason} /> : null}
        </>
      );
    }
    case 'resolved': {
      const outcome = event.payload.outcome;
      const price = text(event.payload, 'resolution_price');
      const note = text(event.payload, 'note');
      return (
        <>
          <Row
            label={UI.detail.outcome}
            value={outcome === true ? UI.detail.outcomeTrue : UI.detail.outcomeFalse}
          />
          {price ? <Row label="结算价" value={price} /> : null}
          {note ? <Row label="备注" value={note} /> : null}
        </>
      );
    }
    case 'cancelled': {
      const reason = text(event.payload, 'reason');
      return reason ? <Row label={UI.detail.reason} value={reason} /> : null;
    }
    default:
      return null;
  }
}

export function EventTimeline({ events }: { events: ThesisEvent[] }) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <h2 className="text-sm font-medium text-text">{UI.detail.timeline}</h2>

      {events.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted">{UI.detail.noEvents}</p>
      ) : (
        <ol className="mt-4 flex flex-col">
          {events.map((event, index) => (
            <li
              key={event.id}
              className={`flex flex-col gap-1 border-border py-3 ${
                index === 0 ? '' : 'border-t'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm font-medium text-text">
                  {EVENT_LABELS[event.eventType] ?? event.eventType}
                </span>
                <span className="tnum text-xs text-text-faint">
                  {formatDateTime(event.createdAt)}
                </span>
              </div>
              <EventBody event={event} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
