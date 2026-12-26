#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PRIORITY = new Map([['P1', 1], ['P2', 2], ['P3', 3]]);
const STATUS = new Set(['PENDING','IN_PROGRESS','DONE','BLOCKED','AWAITING_OWNER']);
const EVIDENCE = new Set(['CODE','TEST','CI','PR','RUNTIME','DOC','USER_REQUEST','BLOCKER','DECISION']);
const RESULT_EVIDENCE = new Set(['CODE','TEST','CI','PR','RUNTIME','DOC','DECISION']);
const present = (s, min = 1) => typeof s === 'string' && s.trim().length >= min &&
  !/^(?:n\/?a|none|null|unknown|tbd|todo|brak|nieznane|placeholder|\?|-)$/iu.test(s.trim());
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const normalize = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/gu, 'l').toLowerCase();
const vagueVerb = /(?:^|[^a-z])(?:sprawdz|przeanalizuj|dowiedz\s+sie|zapytaj|check|analy[sz]e|find\s+out|ask|investigate|verify)(?=$|[^a-z])/u;
const userProxy = /(?:popros|polec|kaz|zlec|ask|tell|have)\s+(?:(?:the|naszego)\s+)?(?:wlasciciela|uzytkownika|owner|user)\b|(?:wlasciciel|uzytkownik|user|owner)\s+(?:musi|powinien|must|needs?\s+to|should|ma\s+wykonac)\b/u;
const keysAllowed = (obj, set) => Object.keys(obj).every(k => set.has(k));
const rootKeys = new Set(['version','taskId','headSha','status','goal','goalVerified','actions']);
const evidenceRef = ref => present(ref) && (/^cmd:\s*\S.+/u.test(ref) || /^source:\s*\S.+/u.test(ref) || /^https?:\/\/\S+$/u.test(ref) || /^.+:[1-9]\d*(?:-[1-9]\d*)?$/u.test(ref) || /^.+#L[1-9]\d*(?:-L[1-9]\d*)?$/u.test(ref));
const actionKeys = new Set(['id','priority','executor','kind','status','action','why','evidence','deliverable','result','blocker','impact']);
const evidenceKeys = new Set(['kind','ref','observation']);

export function evaluateHandoff(report, { requireDone = false, requireOwnerReady = false, expectedTaskId = null, expectedHeadSha = null } = {}) {
  const errors = [];
  const invalid = () => ({ valid: false, complete: false, derivedStatus: null, errors });
  if (!record(report)) { errors.push('report_not_object'); return invalid(); }
  if (!keysAllowed(report, rootKeys)) errors.push('unexpected_report_fields');
  if (report.version !== 1) errors.push('unsupported_version');
  if (!present(report.taskId)) errors.push('missing_task_id');
  if (!present(report.goal, 10)) errors.push('missing_verifiable_goal');
  if (typeof report.goalVerified !== 'boolean') errors.push('missing_goal_verification');
  if (report.headSha !== undefined && (typeof report.headSha !== 'string' || !/^[0-9a-f]{40}$/.test(report.headSha))) errors.push('invalid_head_sha');
  if (expectedTaskId !== null && report.taskId !== expectedTaskId) errors.push('task_id_mismatch');
  if (expectedHeadSha !== null && report.headSha !== expectedHeadSha) errors.push('head_sha_mismatch');
  if (!Array.isArray(report.actions) || report.actions.length === 0 || report.actions.length > 100) {
    errors.push('actions_must_be_nonempty_max_100'); return invalid();
  }

  const ids = new Set();
  let lastPriority = 0;
  for (const [i, a] of report.actions.entries()) {
    const err = code => errors.push(`actions[${i}]:${code}`);
    if (!record(a)) { err('not_object'); continue; }
    if (!keysAllowed(a, actionKeys)) err('unexpected_fields');
    if (!present(a.id) || ids.has(a.id)) err('missing_or_duplicate_id');
    ids.add(a.id);
    const p = PRIORITY.get(a.priority);
    if (!p) err('invalid_priority');
    else if (p < lastPriority) err('priority_order');
    else lastPriority = p;
    if (!STATUS.has(a.status)) err('invalid_status');
    if (!present(a.action, 8)) err('missing_concrete_action');
    else {
      const s = normalize(a.action);
      // Ban vague imperatives in action text, not in quoted evidence or explanation.
      if (vagueVerb.test(s)) err('vague_action');
      if (a.executor === 'AGENT' && userProxy.test(s)) err('hidden_owner_work');
    }
    if (!present(a.why, 10)) err('missing_why');
    if (!present(a.deliverable, 5)) err('missing_deliverable');
    const evidence = Array.isArray(a.evidence) ? a.evidence : [];
    if (!evidence.length || evidence.length > 20) err('missing_or_excessive_evidence');
    for (const e of evidence) {
      if (!record(e) || !keysAllowed(e, evidenceKeys) || !EVIDENCE.has(e.kind) ||
        !evidenceRef(e.ref) || !present(e.observation, 5)) err('invalid_evidence');
    }
    if (a.executor === 'OWNER') {
      const approval = a.kind === 'APPROVAL' && a.status === 'AWAITING_OWNER';
      const humanOnly = a.kind === 'HUMAN_ONLY' && a.status === 'BLOCKED';
      if (!approval && !humanOnly) err('owner_work_not_completed');
      if (!present(a.blocker, 10) || !present(a.impact, 10)) err('missing_owner_blocker_or_impact');
      if (humanOnly && !evidence.some(e => e?.kind === 'BLOCKER')) err('missing_human_only_evidence');
    } else if (a.executor === 'AGENT') {
      if (a.kind !== 'WORK' || a.status === 'AWAITING_OWNER') err('invalid_agent_kind_or_state');
    } else err('invalid_executor');
    if (a.status === 'BLOCKED' && (!present(a.blocker, 10) || !present(a.impact, 10))) err('missing_blocker_or_impact');
    if (a.status === 'DONE' && (!present(a.result, 5) || !evidence.some(e => RESULT_EVIDENCE.has(e?.kind)))) err('missing_result_or_result_evidence');
    if (a.status !== 'DONE' && a.result !== undefined) err('result_on_incomplete_action');
  }
  const states = report.actions.map(a => a?.status);
  const derivedStatus = states.includes('BLOCKED') ? 'BLOCKED'
    : states.includes('AWAITING_OWNER') ? 'AWAITING_OWNER'
    : states.every(s => s === 'DONE') ? 'DONE' : 'IN_PROGRESS';
  if (report.status !== derivedStatus) errors.push('report_status_mismatch');
  if (report.goalVerified !== (derivedStatus === 'DONE')) errors.push('goal_verification_mismatch');
  const complete = errors.length === 0 && derivedStatus === 'DONE';
  if (requireDone && !complete) errors.push('work_incomplete');
  if (requireOwnerReady && (
    derivedStatus !== 'AWAITING_OWNER' ||
    report.actions.filter(a => a?.executor === 'OWNER' && a?.kind === 'APPROVAL' && a?.status === 'AWAITING_OWNER').length !== 1 ||
    !report.actions.some(a => a?.executor === 'AGENT' && a?.status === 'DONE') ||
    report.actions.some(a => a?.executor === 'AGENT' && a?.status !== 'DONE')
  )) errors.push('not_ready_for_owner');
  return { valid: errors.length === 0, complete, derivedStatus, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const requireDone = args.includes('--require-done');
  const requireOwnerReady = args.includes('--require-owner-ready');
  const files = args.filter(a => a !== '--require-done' && a !== '--require-owner-ready');
  try {
    if (files.length !== 1 || files[0].startsWith('-') || requireDone && requireOwnerReady || args.length !== (requireDone || requireOwnerReady ? 2 : 1)) {
      throw new Error('usage: node scripts/agent-handoff-gate.mjs [--require-done|--require-owner-ready] <report.json>');
    }
    const bytes = readFileSync(files[0]);
    if (bytes.length > 1_000_000) throw new Error('report_too_large');
    const result = evaluateHandoff(JSON.parse(bytes.toString('utf8')), { requireDone, requireOwnerReady });
    console.log(JSON.stringify(result));
    process.exitCode = result.valid ? 0 : 1;
  } catch (error) {
    // Never echo report contents or arbitrary parser messages containing input.
    console.error(JSON.stringify({ valid: false, complete: false, errors: [error.message === 'report_too_large' ? 'report_too_large' : 'invalid_report_or_usage'] }));
    process.exitCode = 1;
  }
}
