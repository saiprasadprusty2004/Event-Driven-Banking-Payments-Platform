import { createHash } from 'node:crypto';
import { LosslessNumber, isLosslessNumber } from 'lossless-json';

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const badRequest = (code, message) => new ApiError(400, code, message);
export const notFound = (message) => new ApiError(404, 'NOT_FOUND', message);
export const forbidden = (message) => new ApiError(403, 'FORBIDDEN', message);
export const conflict = (code, message) => new ApiError(409, code, message);
export const sha256 = value => createHash('sha256').update(value).digest('hex');
export function text(value, name, max, min = 1) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) {
    throw badRequest('VALIDATION_FAILED', `${name} must be a string with length ${min}..${max}`);
  }
  return value.trim();
}
export function uuid(value, name = 'id') {
  if (typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw badRequest('VALIDATION_FAILED', `${name} must be a UUID`);
  }
  return value.toLowerCase();
}
export function integer(value, name, min, max) {
  const raw = isLosslessNumber(value) ? value.value : value;
  if ((typeof raw !== 'number' && typeof raw !== 'string') || !/^\d+$/.test(String(raw)))
    throw badRequest('VALIDATION_FAILED', `${name} must be an integer`);
  const result = Number(raw);
  if (!Number.isSafeInteger(result) || result < min || result > max)
    throw badRequest('VALIDATION_FAILED', `${name} must be between ${min} and ${max}`);
  return result;
}
export function money(value, allowZero = false) {
  const raw = isLosslessNumber(value) ? value.value : String(value);
  if (!/^(?:0|[1-9]\d{0,16})(?:\.\d{1,2})?$/.test(raw))
    throw badRequest('VALIDATION_FAILED', 'Amount must have at most 17 integer digits and 2 decimal places');
  const [whole, fraction = ''] = raw.split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents < (allowZero ? 0n : 1n)) throw badRequest('VALIDATION_FAILED', 'Amount must be positive');
  return cents;
}
export function decimal(cents) { return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`; }
export function jsonMoney(value) { return new LosslessNumber(String(value)); }
export function camelRow(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), key === 'dlt_offset' ? jsonMoney(value) : value]));
}
export async function page(db, table, paging, where = '', values = [], map = camelRow, order = 'created_at') {
  // table/order/where are internal constants, never client input.
  const count = (await db.query(`SELECT count(*) FROM ${table} ${where}`, values)).rows[0].count;
  const rows = (await db.query(`SELECT * FROM ${table} ${where} ORDER BY ${order} DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, paging.size, paging.page * paging.size])).rows;
  return { content: rows.map(map), ...paging, totalElements: Number(count), totalPages: Math.ceil(Number(count) / paging.size) };
}
export function pagination(query) {
  return { page: integer(query.page ?? 0, 'page', 0, 1000000), size: integer(query.size ?? 20, 'size', 1, 100) };
}
