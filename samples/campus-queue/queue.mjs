// Local prototype. Re-run with node queue.mjs.
import assert from 'node:assert/strict';

function studentView(studentsAhead) {
  return { minutes: studentsAhead * 2 };
}

assert.equal(studentView(3).minutes, 6);
console.log('3 students ahead → 6 minutes');

let studentsAhead = 3;
studentsAhead = 1; // Simulated staff update
assert.equal(studentView(studentsAhead).minutes, 2);
console.log('Staff changes count to 1 → 2 minutes');
