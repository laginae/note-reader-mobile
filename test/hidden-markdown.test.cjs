const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeAcademicTextForSpeech: clean } = require('../src/speech-text');
test('mobile does not send hidden content or truncate comparisons',()=>{
  assert.equal(clean('Visible %% OMIT %% text.\n~~~\nOMIT\n~~~\nEnd.'), 'Visible text.\nEnd.');
  assert.equal(clean('if a < b and c > d'),'if a < b and c > d');
});
