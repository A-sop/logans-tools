/** Human stat labels aligned with org board / GDS naming (not raw metric_key). */
const LABELS: Record<string, string> = {
  comms_out: 'pieces out',
  comms_in: 'pieces in',
  despatches_cleared: 'despatches cleared',
  new_enrollments: 'new enrollments',
  product_sales: 'product sales',
  collections_eur: 'collections',
  bills_paid_eur: 'bills paid',
  completions: 'completions',
  qual_cash_eur: 'qual cash',
  fsm_commissions_paid_eur: 'FSM commissions paid',
  new_cf_addresses: 'new CF addresses',
  gross_income_eur: 'gross income',
  stats_posted_on_time: 'stats posted on time',
  content_pieces_shipped: 'content pieces shipped',
  artifacts_indexed: 'artifacts indexed',
};

export function humanStatLabel(metricKey: string): string {
  return LABELS[metricKey] ?? metricKey.replace(/_/g, ' ');
}

export function metricUnitFamily(metricKey: string): 'eur' | 'count' {
  return metricKey.endsWith('_eur') ? 'eur' : 'count';
}