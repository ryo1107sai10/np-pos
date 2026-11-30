import test from 'node:test';
import assert from 'node:assert/strict';
import {readRevisionStream,isRevisionStream} from '../docs/revision-stream.mjs';
const encoder=new TextEncoder();
const response=(chunks,{cancel}={})=>new Response(new ReadableStream({start(c){for(const chunk of chunks)c.enqueue(typeof chunk==='string'?encoder.encode(chunk):chunk);c.close();},cancel}),{headers:{'Content-Type':'text/event-stream; charset=utf-8'}});
const frame=(event,result,id)=>`event: ${event}\n${id===undefined?'':`id: ${id}\n`}data: ${JSON.stringify(result)}\n\n`;
test('SSE parses fragmented bytes, heartbeat comments, CRLF and terminal cursor metadata',async()=>{
 const expected={kind:'revisions',cursor:18,revisions:[16,17,18]},text=': connected\n\n: heartbeat\r\n\r\n'+frame('revisions',expected,18).replaceAll('\n','\r\n');
 assert.deepEqual(await readRevisionStream(response([...encoder.encode(text)].map(byte=>Uint8Array.of(byte)))),expected);
 assert.deepEqual(await readRevisionStream(response([frame('idle',{kind:'idle',cursor:0},0)])),{kind:'idle',cursor:0});
 for(const kind of ['reset','access-denied','unavailable'])assert.deepEqual(await readRevisionStream(response([frame(kind,{kind})])),{kind});
 assert.equal(isRevisionStream(Response.json(expected)),false);
});
test('SSE rejects missing terminal frame, mismatched IDs, invalid ordering, extra/private fields and oversized/invalid UTF8',async()=>{
 for(const bad of [': only-heartbeat\n\n',frame('revisions',{kind:'revisions',cursor:4,revisions:[2,4]},4),frame('idle',{kind:'idle',cursor:4},3),
   frame('idle',{kind:'idle',cursor:4,actor:'hidden'},4),frame('reset',{kind:'reset',revision:10}),frame('reset',{kind:'reset'},5),
   'event: reset\ndata: {"kind":"reset"}\n', 'event: reset\ndata: {"kind":"reset"}\ndata: {}\n\n',
   ': '+'x'.repeat(17000)+'\n\n',Uint8Array.of(255)])await assert.rejects(readRevisionStream(response([bad])),/無効/);
 await assert.rejects(readRevisionStream(Response.json({kind:'reset'})),/無効/);
});
test('aborting or receiving a terminal notification releases the reader and cancels its source',async()=>{
 let stopped=0;
 const pending=new Response(new ReadableStream({start(c){c.enqueue(encoder.encode(': connected\n\n'));},cancel(){stopped++;}}),{headers:{'Content-Type':'text/event-stream'}});
 const abort=new AbortController(),read=readRevisionStream(pending,{signal:abort.signal});abort.abort();await assert.rejects(read,/無効/);assert.equal(stopped,1);
 const before=new Response(new ReadableStream({start(c){c.enqueue(encoder.encode(frame('reset',{kind:'reset'})));},cancel(){stopped++;}}),{headers:{'Content-Type':'text/event-stream'}});
 assert.deepEqual(await readRevisionStream(before),{kind:'reset'});assert.equal(stopped,2);
});
