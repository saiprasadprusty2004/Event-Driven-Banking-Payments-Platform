import { randomUUID } from 'node:crypto';
import { one } from './db.js';
import { money, decimal, jsonMoney, badRequest, notFound, integer } from './shared.js';

export const RULE_TYPES = ['MAX_AMOUNT', 'VELOCITY_COUNT', 'DAILY_TOTAL', 'MIN_BENEFICIARY_AGE_MINUTES'];
export const ruleView = r => ({ type: r.rule_type, enabled: r.enabled, threshold: jsonMoney(r.threshold_value),
  windowMinutes: r.window_minutes, description: r.description, updatedAt: r.updated_at });
export async function evaluateFraud(db, userId, amount, beneficiary) {
  const rules = (await db.query('SELECT * FROM fraud_rules WHERE enabled=true ORDER BY rule_type')).rows;
  const matches = [];
  const now = new Date();
  for (const rule of rules) {
    const threshold = money(rule.threshold_value, true);
    let matched = false;
    switch (rule.rule_type) {
      case 'MAX_AMOUNT': matched = amount > threshold; break;
      case 'VELOCITY_COUNT': {
        const row = await one(db, "SELECT count(*) FROM transfers WHERE user_id=$1 AND created_at>$2::timestamptz-($3 * interval '1 minute')", [userId, now, rule.window_minutes]);
        matched = BigInt(row.count) >= threshold / 100n;
        break;
      }
      case 'DAILY_TOTAL': {
        const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const row = await one(db, "SELECT COALESCE(sum(amount),0) AS total FROM transfers WHERE user_id=$1 AND status='COMPLETED' AND created_at>=$2", [userId, day]);
        matched = money(row.total, true) + amount > threshold;
        break;
      }
      case 'MIN_BENEFICIARY_AGE_MINUTES':
        matched = BigInt(now.getTime() - new Date(beneficiary.created_at).getTime()) < (threshold / 100n) * 60000n;
        break;
      default: throw new Error('Unknown persisted fraud rule');
    }
    if (matched) matches.push(rule.rule_type);
  }
  return matches;
}
export async function recordDecision(db, transferId, matches) {
  await db.query(`INSERT INTO fraud_decisions(id,transfer_id,decision,matched_rules,created_at) VALUES($1,$2,$3,$4,now())`,
    [randomUUID(),transferId,matches.length ? 'REJECT' : 'ALLOW',matches.length ? matches.join(',') : null]);
}
export async function updateRule(db, type, body) {
  if (!RULE_TYPES.includes(type)) throw badRequest('VALIDATION_FAILED','Unknown fraud rule type');
  if (typeof body.enabled !== 'boolean') throw badRequest('VALIDATION_FAILED','enabled must be boolean');
  const threshold = money(body.threshold, true);
  const window = body.windowMinutes == null ? null : integer(body.windowMinutes, 'windowMinutes', 1, 2147483647);
  if (type === 'VELOCITY_COUNT' && window == null) throw badRequest('INVALID_WINDOW','Velocity rule requires a positive window');
  const row = await one(db, `UPDATE fraud_rules SET enabled=$1,threshold_value=$2,window_minutes=$3,updated_at=now(),version=version+1
    WHERE rule_type=$4 RETURNING *`, [body.enabled,decimal(threshold),window,type]);
  if (!row) throw notFound('Fraud rule not found');
  return ruleView(row);
}
