import assert from 'node:assert/strict';
import {it} from 'node:test';
import {createRefreshController} from '../src/client/refresh';
it('coalesces background loads but waits for a new pass after a write', async()=>{
  let count=0;
  const releases: (()=>void)[]=[];
  const refresh=createRefreshController(async()=>{count++;await new Promise<void>(resolve=>releases.push(resolve));});
  const first=refresh();
  await Promise.resolve();
  assert.equal(refresh(),first);
  const saved=refresh(true);
  assert.equal(saved,first);
  releases.shift()!();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(count,2);
  releases.shift()!();
  await saved;
  assert.equal(count,2);
});
it('allows a new load after an error instead of retaining a rejected promise',async()=>{
  let calls=0;
  const refresh=createRefreshController(async()=>{if(++calls===1)throw Error('offline');});
  await assert.rejects(refresh(),/offline/);
  await refresh();
  assert.equal(calls,2);
});
