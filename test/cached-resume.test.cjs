const test = require('node:test'), assert = require('node:assert/strict');
const { chunkDigest, restorePreparedChunks, audioCheckpoint } = require('../src/cached-resume');
const cp = async text => ({ audioId: 'a'.repeat(32), digest: await chunkDigest(text), length: text.length, partIndex: 1, audioTime: 3 });
test('prepared resume reconstructs the original chunk across newly calculated boundaries', async () => {
  const text = 'The public route continues across the next page.';
  const saved = { anchor: text, cachedAudio: await cp(text) };
  const result = await restorePreparedChunks([{text:'Intro. The public route continues',metadata:{pageNumber:1}},
    {text:'across the next page. A closing sentence.',metadata:{pageNumber:2}}], saved);
  assert.equal(result.chunks[0].text, text); assert.deepEqual(result.checkpoint, saved.cachedAudio);
  assert.equal(result.chunks[1].text, 'A closing sentence.'); assert.equal(result.chunks[1].metadata.pageNumber,2);
});
test('resume rejects ambiguous/absent anchors and drops exact timing for changed text or legacy history', async () => {
  const text = 'A unique public passage. More words.';
  assert.equal(await restorePreparedChunks([text,text],{anchor:'A unique public passage.'}),null);
  assert.equal(await restorePreparedChunks([text],{anchor:'Some other sentence.'}),null);
  const changed = await restorePreparedChunks([text],{anchor:'A unique public passage.',cachedAudio:await cp(text+' Changed.')});
  assert.equal(changed.checkpoint,null); assert.equal(changed.chunks[0].text,text);
  assert.equal((await restorePreparedChunks([text],{anchor:text})).checkpoint,null);
});
test('recording requires the original cache id and a valid seekable time', async () => {
  const text = 'The public walking route.';
  const audio = {currentTime:3,duration:30,noteReaderCheckpoint:await cp(text)};
  assert.ok(audioCheckpoint(audio));
  for(const change of [{seeking:true},{duration:3},{currentTime:0},{noteReaderCheckpoint:{}}])assert.equal(audioCheckpoint({...audio,...change}),null);
});
