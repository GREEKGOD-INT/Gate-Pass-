'use strict';
function json(statusCode, body) { return { statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) }; }
function getActor(event) { const a = event.requestContext?.authorizer || {}; const c = a.jwt?.claims || a.claims || {}; const userId = c.sub || c.userId || a.principalId; const rr = c['cognito:groups'] || c['custom:role'] || c.role || a.role || ''; const roles = (Array.isArray(rr) ? rr : String(rr).replace(/[\[\]]/g, '').split(/[ ,]+/)).map(x => String(x).toLowerCase()).filter(Boolean); if (!userId || !roles.length) throw Object.assign(new Error('Authentication required'), { statusCode: 401 }); return { userId, roles }; }
function requireRole(actor, allowed) { if (!allowed.some(r => actor.roles.includes(r))) throw Object.assign(new Error('You do not have permission to perform this action'), { statusCode: 403 }); }
function parseBody(e) { try { return typeof e.body === 'string' ? JSON.parse(e.body || '{}') : (e.body || {}); } catch { throw Object.assign(new Error('Request body must be valid JSON'), { statusCode: 400 }); } }
module.exports = { json, getActor, requireRole, parseBody };
