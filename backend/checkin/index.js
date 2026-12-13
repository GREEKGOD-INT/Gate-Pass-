'use strict';
const crypto = require('node:crypto');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { json, getActor, requireRole, parseBody } = require('./lib/http');
const personA = require('./lib/personA');
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const T = { passes: process.env.PASSES_TABLE || 'Passes', logs: process.env.SCAN_LOGS_TABLE || 'ScanLogs', duplicates: process.env.DUPLICATE_ATTEMPTS_TABLE || 'DuplicateAttempts' };
const iso = value => new Date(value).toISOString();
const validDate = value => Number.isFinite(Date.parse(value));
const ms = v => typeof v === 'number' ? v * 1000 : Date.parse(v); // Person A stores seconds
const responseResult = (result, extra = {}) => json(200, { result, ...extra });

async function getPass(passId) { const r = await db.send(new GetCommand({ TableName: T.passes, Key: { passId }, ConsistentRead: true })); return r.Item; }
async function logExists(scanId) { const r = await db.send(new GetCommand({ TableName: T.logs, Key: { scanId }, ConsistentRead: true })); return r.Item; }
function scanLog(scan) { return { scanId: scan.scanId, passId: scan.passId, scannerId: scan.scannerId, scannedAt: iso(scan.scannedAt), source: scan.source, result: 'ok', createdAt: new Date().toISOString() }; }
function duplicateItem(scan) { return { attemptId: scan.scanId, passId: scan.passId, scannerId: scan.scannerId, attemptedAt: iso(scan.scannedAt), source: scan.source }; }

async function processOnlineScan({ passId, scannerId, scannedAt, scanId }) {
  if (await logExists(scanId)) return 'already_used';
  const pass = await getPass(passId);
  if (!pass) return 'invalid';
  const time = Date.parse(scannedAt);
  if (time < ms(pass.validFrom) || time > ms(pass.validTo)) return 'expired';
  const log = scanLog({ scanId, passId, scannerId, scannedAt, source: 'online' });
  try {
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: T.passes, Key: { passId }, UpdateExpression: 'SET used = :yes, usedAt = :at, usedByScanId = :scan, usedByScannerId = :scanner, updatedAt = :at', ConditionExpression: 'attribute_not_exists(usedAt)', ExpressionAttributeValues: { ':yes': true, ':at': iso(scannedAt), ':scan': scanId, ':scanner': scannerId } } },
      { Put: { TableName: T.logs, Item: log, ConditionExpression: 'attribute_not_exists(scanId)' } }
    ] }));
    return 'ok';
  } catch (e) {
    if (e.name === 'TransactionCanceledException' || e.name === 'ConditionalCheckFailedException') {
      if (!(await logExists(scanId))) await recordDuplicate({ scanId, passId, scannerId, scannedAt, source: 'online' }, 'REPLAY');
      return 'already_used';
    }
    throw e;
  }
}

/** Offline scans are processed in timestamp order. An earlier scan arriving late replaces
 * the current winner; the displaced scan is retained in DuplicateAttempts and marked duplicate. */
async function processOfflineScan(scan, retryCount = 0) {
  if (await logExists(scan.scanId)) return 'already_used'; // retry-safe: do not write it twice
  const pass = await getPass(scan.passId);
  if (!pass) return 'invalid';
  const at = Date.parse(scan.scannedAt);
  if (at < ms(pass.validFrom) || at > ms(pass.validTo)) return 'expired';
  const previous = pass.usedAt ? { scanId: pass.usedByScanId, scannerId: pass.usedByScannerId, scannedAt: pass.usedAt } : null;
  const newLog = scanLog({ ...scan, source: 'offline_sync' });
  const transact = [
    { Update: { TableName: T.passes, Key: { passId: scan.passId }, UpdateExpression: 'SET used = :yes, usedAt = :at, usedByScanId = :scan, usedByScannerId = :scanner, updatedAt = :at', ConditionExpression: 'attribute_not_exists(usedAt) OR usedAt > :at', ExpressionAttributeValues: { ':yes': true, ':at': iso(scan.scannedAt), ':scan': scan.scanId, ':scanner': scan.scannerId } } },
    { Put: { TableName: T.logs, Item: newLog, ConditionExpression: 'attribute_not_exists(scanId)' } }
  ];
  if (previous?.scanId) {
    transact.push({ Update: { TableName: T.logs, Key: { scanId: previous.scanId }, UpdateExpression: 'SET #r = :duplicate', ConditionExpression: 'attribute_exists(scanId)', ExpressionAttributeNames: { '#r': 'result' }, ExpressionAttributeValues: { ':duplicate': 'duplicate' } } });
    transact.push({ Put: { TableName: T.duplicates, Item: { attemptId: previous.scanId, passId: scan.passId, scannerId: previous.scannerId || 'unknown', attemptedAt: iso(previous.scannedAt), source: 'offline_sync', reason: 'EARLIER_SCAN_RECEIVED_LATE' }, ConditionExpression: 'attribute_not_exists(attemptId)' } });
  }
  try {
    await db.send(new TransactWriteCommand({ TransactItems: transact }));
    return 'ok';
  } catch (e) {
    if (e.name === 'TransactionCanceledException' || e.name === 'ConditionalCheckFailedException') {
      if (await logExists(scan.scanId)) return 'already_used';
      // Re-read after a race. If this scan is earlier than the current winner, retry
      // the conditional transaction so the earliest timestamp remains authoritative.
      const latest = await getPass(scan.passId);
      if (latest?.usedAt && Date.parse(latest.usedAt) > Date.parse(scan.scannedAt) && retryCount < 4) {
        return processOfflineScan(scan, retryCount + 1);
      }
      await recordDuplicate(scan, 'LATER_OR_CONCURRENT_SCAN');
      return 'already_used';
    }
    throw e;
  }
}
async function recordDuplicate(scan, reason) {
  try {
    await db.send(new TransactWriteCommand({ TransactItems: [
      { Put: { TableName: T.logs, Item: { ...scanLog({ source: 'offline_sync', ...scan }), result: 'duplicate' }, ConditionExpression: 'attribute_not_exists(scanId)' } },
      { Put: { TableName: T.duplicates, Item: { ...duplicateItem(scan), reason }, ConditionExpression: 'attribute_not_exists(attemptId)' } }
    ] }));
  } catch (e) { if (e.name !== 'TransactionCanceledException' && e.name !== 'ConditionalCheckFailedException') throw e; }
}

async function checkin(event) {
  const actor = getActor(event); requireRole(actor, ['guard', 'faculty']);
  const body = parseBody(event);
  const token = body.payload || body.passToken;
  if (!token || !body.scannerId) throw Object.assign(new Error('payload and scannerId are required'), { statusCode: 400 });
  const verification = await personA.verifyPass(token);
  if (!verification?.valid || !verification.passId) return responseResult('invalid');
  const pass = await getPass(verification.passId);
  if (!pass) return responseResult('invalid');
  const scannedAt = new Date().toISOString();
  if (Date.now() < ms(pass.validFrom) || Date.now() > ms(pass.validTo)) return responseResult('expired');
  const result = await processOnlineScan({ passId: verification.passId, scannerId: body.scannerId, scannedAt, scanId: body.scanId || crypto.randomUUID() });
  return responseResult(result);
}
async function sync(event) {
  const actor = getActor(event); requireRole(actor, ['guard', 'faculty']);
  const body = parseBody(event);
  if (!Array.isArray(body.scans) || body.scans.length < 1 || body.scans.length > 500) throw Object.assign(new Error('scans must be an array containing 1–500 scans'), { statusCode: 400 });
  const normalized = body.scans.map((s, i) => {
    if (!s.qr || !s.scannerId || !s.scannedAt || !s.scanId || !validDate(s.scannedAt)) throw Object.assign(new Error(`Scan at index ${i} requires qr, scannerId, scanId and a valid scannedAt`), { statusCode: 400 });
    return { qr: String(s.qr), passId: String(s.passId || ''), scannerId: String(s.scannerId), scanId: String(s.scanId), scannedAt: iso(s.scannedAt), source: 'offline_sync' };
  });
  const unique = new Map();
  for (const s of normalized) { if (unique.has(s.scanId) && JSON.stringify(unique.get(s.scanId)) !== JSON.stringify(s)) throw Object.assign(new Error(`Conflicting duplicate scanId: ${s.scanId}`), { statusCode: 400 }); unique.set(s.scanId, s); }
  const scans = [...unique.values()].sort((a, b) => Date.parse(a.scannedAt) - Date.parse(b.scannedAt));
  const results = [];
  for (const { qr, ...scan } of scans) {
    // Trust the passId inside the signed QR, checked as of the time it was scanned
    const v = await personA.verifyPass(qr, Math.floor(Date.parse(scan.scannedAt) / 1000));
    const result = v.valid ? await processOfflineScan({ ...scan, passId: v.passId }) : 'invalid';
    results.push({ scanId: scan.scanId, passId: v.passId || scan.passId, result });
  }
  return json(200, { results, processed: results.length });
}
exports.handler = async event => {
  try {
    const method = event.requestContext?.http?.method || event.httpMethod;
    const path = event.rawPath || event.path || '';
    if (method === 'POST' && path.endsWith('/checkin')) return await checkin(event);
    if (method === 'POST' && path.endsWith('/sync')) return await sync(event);
    return json(404, { message: 'Route not found' });
  } catch (e) { return json(e.statusCode || 500, { message: e.statusCode ? e.message : 'Internal server error' }); }
};
exports._internals = { processOnlineScan, processOfflineScan, recordDuplicate };
