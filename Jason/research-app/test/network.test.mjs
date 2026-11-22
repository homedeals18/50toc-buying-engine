import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ScavioProvider} from '../server/provider.mjs';
import {transportError,eventFor} from '../server/errors.mjs';

test('denied network access is actionable, nonretryable and retains only a safe transport code',async()=>{
  const secret='synthetic-never-log-this',events=[];
  const provider=new ScavioProvider({event:async e=>events.push(e)},{configured:()=>true,read:async()=>secret},{fetcher:async()=>{throw new TypeError('fetch failed '+secret,{cause:Object.assign(new Error('connect '+secret),{code:'EACCES'})});}});
  await assert.rejects(provider.usage(),e=>e.code==='NETWORK_ACCESS_DENIED'&&!e.retryable&&e.stage==='transport'&&!!e.eventId&&!e.message.includes(secret));
  assert.equal(events.length,1);assert.equal(events[0].transportCode,'EACCES');assert.equal(events[0].httpStatus,null);assert(!JSON.stringify(events).includes(secret));
});
test('DNS, timeout, aggregate denial and unknown raw errors remain distinct without leaking text',()=>{
  const dns=transportError({cause:{code:'ENOTFOUND',message:'private URL'}});assert.equal(eventFor(dns,'usage').transportCode,'ENOTFOUND');assert(dns.retryable);
  const timeout=transportError({name:'TimeoutError'});assert.equal(timeout.code,'PROVIDER_TIMEOUT');
  const denied=transportError({cause:{errors:[{code:'EPERM'}]}});assert.equal(denied.code,'NETWORK_ACCESS_DENIED');assert(!denied.retryable);
  const unknown=transportError({cause:{code:'secret-key',message:'secret-key'}});assert(!JSON.stringify(eventFor(unknown,'usage')).includes('secret-key'));
});
