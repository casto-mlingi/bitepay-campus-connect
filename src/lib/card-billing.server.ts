import { applyCardRow, nextCardRow, type CardEnv, type CardEvent, type CardPlan, type CardSubRow } from "./card-billing";

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function ensureCardTables(sql: any): Promise<void> {
  await sql`
    create table if not exists card_subscriptions (
      paddle_subscription_id text primary key,
      org_id text not null,
      customer_id text not null default '',
      plan text not null,
      pending_plan text,
      status text not null,
      period_end timestamptz,
      cancel_at_period_end boolean not null default false,
      environment text not null,
      event_at timestamptz not null,
      updated_at timestamptz not null default now()
    )`;
  await sql`create index if not exists card_subscriptions_org_idx on card_subscriptions (org_id, environment)`;
}

const ms = (v: unknown) => (v == null ? null : new Date(v as string).getTime());
export function toCardRow(r: Record<string, unknown>): CardSubRow {
  return {
    paddle_subscription_id: String(r["paddle_subscription_id"]), org_id: String(r["org_id"]), customer_id: String(r["customer_id"] ?? ""),
    plan: r["plan"] as CardPlan, pending_plan: (r["pending_plan"] as CardPlan | null) ?? null, status: String(r["status"]),
    period_end: ms(r["period_end"]), cancel_at_period_end: !!r["cancel_at_period_end"], environment: r["environment"] as CardEnv, event_at: ms(r["event_at"]) ?? 0,
  };
}

/** Stores a verified subscription event and updates the owner's stores in the shared records (row-locked). */
export async function recordCardEvent(sql: any, env: CardEnv, e: CardEvent): Promise<CardSubRow | null> {
  await ensureCardTables(sql);
  return sql.begin(async (tx: any) => {
    const [r] = await tx`select * from card_subscriptions where paddle_subscription_id=${e.subscription_id} for update`;
    const prev = r ? toCardRow(r) : null;
    const next = nextCardRow(prev, e, env);
    if (!next) return null;
    const periodEnd = next.period_end == null ? null : new Date(next.period_end);
    await tx`
      insert into card_subscriptions (paddle_subscription_id, org_id, customer_id, plan, pending_plan, status, period_end, cancel_at_period_end, environment, event_at)
      values (${next.paddle_subscription_id}, ${next.org_id}, ${next.customer_id}, ${next.plan}, ${next.pending_plan}, ${next.status}, ${periodEnd}, ${next.cancel_at_period_end}, ${next.environment}, ${new Date(next.event_at)})
      on conflict (paddle_subscription_id) do update set customer_id=excluded.customer_id, plan=excluded.plan, pending_plan=excluded.pending_plan,
        status=excluded.status, period_end=excluded.period_end, cancel_at_period_end=excluded.cancel_at_period_end, event_at=excluded.event_at, updated_at=now()`;
    const [cur] = await tx`select revision, payload from app_snapshots where key='global' for update`;
    if (cur) {
      const snap = JSON.parse(String(cur.payload));
      const out = applyCardRow(snap, next, prev);
      if (out !== snap) await tx`update app_snapshots set revision=${Number(cur.revision) + 1}, payload=${JSON.stringify(out)}, updated_at=now() where key='global'`;
    }
    return next;
  });
}

/** The owner's most recent card subscription in this environment. */
export async function loadCardRow(sql: any, orgId: string, env: CardEnv): Promise<CardSubRow | null> {
  await ensureCardTables(sql);
  const [r] = await sql`select * from card_subscriptions where org_id=${orgId} and environment=${env}
    order by (status in ('active','trialing','past_due')) desc, updated_at desc limit 1`;
  return r ? toCardRow(r) : null;
}
