// SRL11 FX: isolated ordinary-note writer adapter. No browser, network, or disk I/O.
'use strict';
const { createHash } = require('node:crypto');
const digest = (text) => createHash('sha256').update(text, 'utf8').digest('hex');
function error(code) { return Object.assign(new Error(code), {code}); }
function createOrdinaryWriter({appBuild, authorizedBuild, port}) {
  if (typeof authorizedBuild !== 'string' || !authorizedBuild || typeof port?.observe !== 'function' ||
      typeof port?.stage !== 'function' || typeof port?.commitVerified !== 'function') throw error('PORT_CONTRACT');
  // Composition receives the build identity from the trusted host, not from the save payload.
  return async function writeSnapshot(snapshot, request) {
    if (appBuild !== authorizedBuild) throw error('BUILD_REFUSED');
    if (request?.resourceType !== 'note' || request.noteId !== snapshot?.id || request.snapshot !== snapshot ||
        typeof snapshot.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(snapshot.id) ||
        typeof request.saveRequestId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(request.saveRequestId) ||
        !Number.isSafeInteger(request.revision) || request.revision < 1 || snapshot.revision !== request.revision ||
        typeof snapshot.body !== 'string' || Buffer.byteLength(snapshot.body) > 65536 ||
        Object.keys(snapshot).some(k=>!['id','revision','body'].includes(k))) throw error('SHAPE_REFUSED');
    // This narrow schema is a fixture, not Memo's full body/attachment schema.
    const subject = snapshot.id;
    const bytes = JSON.stringify({id:subject, revision:snapshot.revision, body:snapshot.body});
    const hash = digest(bytes);
    const expected = await port.observe(subject);
    if (!expected || expected.subject !== subject || expected.state !== 'VERIFIED' || typeof expected.token !== 'string' ||
        !Number.isSafeInteger(expected.generation) || expected.generation !== request.revision - 1) throw error('FRESHNESS_UNKNOWN_OR_STALE');
    const proposal = Object.freeze({subject, generation: request.revision, parent:expected.token, hash, bytes, requestId:request.saveRequestId});
    const staged = await port.stage(proposal);
    if (!staged || staged.hash !== hash || staged.requestId !== proposal.requestId || !staged.key) throw error('STAGE_UNCONFIRMED');
    // Must authenticate witness/receipt and atomically check its token inside commitVerified.
    // Before that, a staged entry is quarantined, not observable as visible saved state.
    const committed = await port.commitVerified(expected.token, proposal, staged);
    if (!committed || committed.state !== 'COMMITTED' || committed.hash !== hash ||
        committed.generation !== proposal.generation || committed.requestId !== proposal.requestId) throw error('COMMIT_UNCONFIRMED');
    return snapshot;
  };
}
module.exports = {createOrdinaryWriter, digest};
