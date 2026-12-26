import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHandoff } from './agent-handoff-gate.mjs';
const evidence = [{kind:'TEST', ref:'cmd: node --test test/contract.test.mjs', observation:'One targeted check passed.'}];
const action = (overrides = {}) => ({
  id:'a1', priority:'P1', executor:'AGENT', kind:'WORK', status:'DONE',
  action:'Uruchom test kontraktu i zapisz wynik', why:'Zmiana wymaga dowodu poprawności.',
  deliverable:'Wynik testu', result:'Test zaliczony', evidence, ...overrides,
});
const report = (actions = [action()], status='DONE') => ({version:1, taskId:'AIS-TEST', status, goal:'All contract tests have passed', goalVerified:status === 'DONE', actions});
const pending = (overrides = {}) => {
  const a = action({status:'PENDING',...overrides});
  delete a.result;
  return a;
};
const owner = (overrides = {}) => pending({
  executor:'OWNER', kind:'APPROVAL', status:'AWAITING_OWNER',
  action:'Zatwierdź merge PR #12 na podanym SHA',
  blocker:'Operacja wymaga zgody właściciela.', impact:'Bez zgody nie nastąpi merge.', ...overrides,
});
test('completed contract passes both gates', () => {
  assert.deepEqual(evaluateHandoff(report(), {requireDone:true}), {valid:true,complete:true,derivedStatus:'DONE',errors:[]});
});
test('agent pending is valid handoff, not complete', () => {
  const r = report([pending()], 'IN_PROGRESS');
  assert.equal(evaluateHandoff(r).valid,true);
  assert.equal(evaluateHandoff(r,{requireDone:true}).valid,false);
});
test('vague points rejected in Polish and English, even after prefix', () => {
  for (const a of ['Sprawdź CI','P2: przeanalizuj logi','Dowiedz się, co się stało','Zapytaj o status','Check the CI','Run this, then analyze logs','Find out what happened','Verify the result']) {
    assert.match(evaluateHandoff(report([action({action:a})])).errors.join(','),/vague_action/);
  }
});
test('hidden assignment to user is rejected', () => {
  assert.match(evaluateHandoff(report([action({action:'Poproś użytkownika o uruchomienie komend'})])).errors.join(','),/hidden_owner_work/);
});
test('owner approval cannot be claimed done', () => {
  const r = report([owner()], 'AWAITING_OWNER');
  assert.equal(evaluateHandoff(r).valid,true);
  assert.equal(evaluateHandoff(r,{requireDone:true}).valid,false);
  assert.match(evaluateHandoff(report([action({executor:'OWNER',kind:'APPROVAL'})])).errors.join(','),/owner_work_not_completed/);
  assert.match(evaluateHandoff(report([owner()], 'DONE')).errors.join(','),/report_status_mismatch/);
});
test('human-only needs explicit blocker evidence and impact', () => {
  const a = owner({kind:'HUMAN_ONLY',status:'BLOCKED',action:'Zaloguj konto Google w oknie autoryzacji'});
  assert.match(evaluateHandoff(report([a],'BLOCKED')).errors.join(','),/missing_human_only_evidence/);
  a.evidence = [{kind:'BLOCKER',ref:'source: runtime login authorization',observation:'Interaktywna zgoda Google jest wymagana.'}];
  assert.equal(evaluateHandoff(report([a],'BLOCKED')).valid,true);
  delete a.impact;
  assert.equal(evaluateHandoff(report([a],'BLOCKED')).valid,false);
});
test('why, evidence, deliverable and result are mandatory', () => {
  for (const field of ['why','evidence','deliverable','result']) {
    const a = action(); delete a[field];
    assert.equal(evaluateHandoff(report([a])).valid,false,field);
  }
  assert.equal(evaluateHandoff(report([action({evidence:[{kind:'USER_REQUEST',ref:'https://github.com/example/repo/issues/4',observation:'Asked for work.'}]})])).valid,false);
});
test('priority order, ids, status and extra fields are fail-closed', () => {
  assert.equal(evaluateHandoff(report([action({priority:'P2'}),action({id:'a2',priority:'P1'})])).valid,false);
  assert.equal(evaluateHandoff(report([action(),action()])).valid,false);
  assert.equal(evaluateHandoff({...report(), extra:'Untracked instruction'}).valid,false);
  assert.equal(evaluateHandoff(report([action({priority:'P4'})])).valid,false);
  assert.equal(evaluateHandoff(report([action({evidence:[null]})])).valid,false);
  assert.equal(evaluateHandoff(report([])).valid,false);
});
test('owner-ready requires all agent work done and one approval, exact identity when provided', () => {
  const a = owner({id:'a2'});
  const r = {...report([action(),a],'AWAITING_OWNER'), headSha:'a'.repeat(40)};
  const options = {requireOwnerReady:true,expectedTaskId:'AIS-TEST',expectedHeadSha:'a'.repeat(40)};
  assert.equal(evaluateHandoff(r,options).valid,true);
  assert.equal(evaluateHandoff(r,options).complete,false);
  assert.equal(evaluateHandoff(r,{...options,expectedHeadSha:'b'.repeat(40)}).valid,false);
  assert.equal(evaluateHandoff(r,{...options,expectedTaskId:'OTHER'}).valid,false);
  assert.equal(evaluateHandoff(report([a],'AWAITING_OWNER'),{requireOwnerReady:true}).valid,false);
  assert.equal(evaluateHandoff(report([pending(),a],'AWAITING_OWNER'),{requireOwnerReady:true}).valid,false);
  assert.equal(evaluateHandoff(report([action(),a,owner({id:'a3'})],'AWAITING_OWNER'),{requireOwnerReady:true}).valid,false);
});


test('evidence references require command, exact file line or source', () => {
  for (const ref of ['AGENTS.md','some logs','unknown']) {
    assert.match(evaluateHandoff(report([action({evidence:[{kind:'DOC',ref,observation:'Observed rule text.'}]})])).errors.join(','),/invalid_evidence/);
  }
  for (const ref of ['cmd: node --test scripts/gate.test.mjs','AGENTS.md:12','https://example.com/docs','source: owner message']) {
    assert.equal(evaluateHandoff(report([action({evidence:[{kind:'DOC',ref,observation:'Observed rule text.'}]})])).valid,true,ref);
  }
});
test('completion condition and its verification cannot be omitted or misrepresented', () => {
  const missing = report(); delete missing.goal;
  assert.match(evaluateHandoff(missing).errors.join(','),/missing_verifiable_goal/);
  assert.match(evaluateHandoff({...report(),goalVerified:false}).errors.join(','),/goal_verification_mismatch/);
  assert.match(evaluateHandoff({...report([pending()],'IN_PROGRESS'),goalVerified:true}).errors.join(','),/goal_verification_mismatch/);
  const unverified = report(); delete unverified.goalVerified;
  assert.match(evaluateHandoff(unverified).errors.join(','),/missing_goal_verification/);
});
