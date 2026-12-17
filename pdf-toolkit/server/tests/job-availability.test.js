const { test } = require('node:test');
const assert = require('node:assert/strict');
const { waitForJobAvailability } = require('../utils/jobAvailability');

test('maintenance holds queued input without spending retries and resumes when the tool returns', async () => {
  let checks = 0, touched = 0, elapsed = 0;
  const job = { timestamp: 0, data: { filePath: 'input.pdf', conversionType: 'edit-pdf' }, discard() { assert.fail('Fresh input discarded'); } };
  await waitForJobAvailability(job, {
    check: async tool => { assert.equal(tool, 'edit-pdf'); if (++checks < 3) throw Object.assign(new Error('Paused'), { status: 503 }); },
    now: () => elapsed,
    touch: async file => { assert.equal(file, 'input.pdf'); touched++; },
    sleep: async milliseconds => { elapsed += milliseconds; },
  });
  assert.equal(touched, 2); assert.equal(elapsed, 10000); assert.equal(checks, 3);
});

test('paused queued inputs still expire at their original deadline and unrelated failures propagate', async () => {
  let discarded = false;
  const job = { timestamp: 0, data: { ocrType: 'extract-text-pdf', filePath: 'input.pdf' }, discard() { discarded = true; } };
  await assert.rejects(waitForJobAvailability(job, { now: () => 3600001, check: async () => assert.fail('Expired input processed') }), { status: 410 });
  assert.equal(discarded, true);
  await assert.rejects(waitForJobAvailability(job, { now: () => 0, check: async tool => { assert.equal(tool, 'ocr'); throw Object.assign(new Error('Blocked'), { status: 403 }); } }), { status: 403 });
});
