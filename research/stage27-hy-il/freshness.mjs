const validDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const sameRecord = (a, b) => a?.document === b?.document && a?.generation === b?.generation && a?.digest === b?.digest;

export async function digest(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

export async function linkEntry(record, previous = null) {
  if (!record?.document || !Number.isSafeInteger(record.generation) || record.generation < 1 || !validDigest(record.digest)) {
    throw new TypeError('Invalid generation record');
  }
  if (previous && (previous.document !== record.document || previous.generation + 1 !== record.generation || !validDigest(previous.link))) {
    throw new RangeError('Non-consecutive generation');
  }
  if (!previous && record.generation !== 1) throw new RangeError('First generation must be one');
  const fields = [record.document, record.generation, record.digest, previous?.link ?? null];
  return { document: fields[0], generation: fields[1], digest: fields[2], previousLink: fields[3],
    link: await digest(JSON.stringify(fields)) };
}

export async function verifyHistory(records) {
  let previous = null;
  try {
    for (const row of records) {
      const expected = await linkEntry(row, previous);
      if (expected.link !== row.link || expected.previousLink !== row.previousLink) return null;
      previous = expected;
    }
  } catch { return null; }
  return previous;
}

export function assess({ first, last, localHead, trustedFloor, writeBoundary = null, restored = null }) {
  const result = { contentMatches: Boolean(first && last && first.document === last.document && first.digest === last.digest),
    generationMatches: Boolean(first && last && sameRecord(first, last)),
    writeDetected: first && last && !sameRecord(first, last) ? 'CHANGE_OBSERVED' : 'UNKNOWN',
    freshness: 'UNKNOWN', restoreMatch: Boolean(last && restored && sameRecord(last, restored)), migrationReady: false };
  if (!localHead || !last || !trustedFloor || trustedFloor.document !== last.document) return result;
  if (last.generation < trustedFloor.generation) return { ...result, freshness: 'HOLD_ROLLBACK' };
  if (!sameRecord(localHead, last) || (last.generation === trustedFloor.generation &&
      (!sameRecord(last, trustedFloor) || localHead.link !== trustedFloor.link))) {
    return { ...result, freshness: 'HOLD_CONFLICT' };
  }
  if (last.generation > trustedFloor.generation) return { ...result, freshness: 'HOLD_UNANCHORED' };
  if (writeBoundary?.capturedLink === localHead.link && writeBoundary?.verifiedStopped === true) {
    return { ...result, freshness: 'MATCH_AT_TEST_BOUNDARY' };
  }
  return { ...result, freshness: 'FLOOR_MATCH_LATER_WRITES_UNKNOWN' };
}
