import {readRevisionEvents,maxRevisionWaitMs} from './revision-events.mjs';
import {ApiError,requireCondition} from './policy.mjs';

// A stream is deliberately short-lived. The browser resubscribes using its
// actual projected state revision, never a cursor accepted from a notification
// alone. Membership and effective role are checked by every primary poll.
const pulseMs=2000;
const encoder=new TextEncoder();
const eventFrame=result=>encoder.encode(`event: ${result.kind}\n${Number.isSafeInteger(result.cursor)?`id: ${result.cursor}\n`:''}data: ${JSON.stringify(result)}\n\n`);
const commentFrame=text=>encoder.encode(`: ${text}\n\n`);
export const wantsRevisionStream=request=>String(request.headers.get('accept')??'').split(',').some(value=>value.split(';')[0].trim().toLowerCase()==='text/event-stream');

export async function openRevisionStream(db,actor,storeId,query,{signal,clock=Date.now,sleep,read=readRevisionEvents}={}){
  requireCondition(Number.isSafeInteger(query?.waitMs)&&query.waitMs>=0&&query.waitMs<=maxRevisionWaitMs,
    400,'invalid-event-cursor','同期の表示位置を確認してください。');
  const started=clock(),deadline=started+query.waitMs;
  // Validate before opening headers: unauthorized callers receive ordinary
  // HTTP 403 and no stream. A changed scope returns only a private reset.
  const initial=await read(db,actor,storeId,{...query,waitMs:0},{signal,clock,...(sleep&&{sleep})});
  const abort=new AbortController();
  const cancel=()=>abort.abort();
  if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
  const release=()=>signal?.removeEventListener('abort',cancel);
  const stream=new ReadableStream({
    start(controller){
      const send=bytes=>{if(!abort.signal.aborted)controller.enqueue(bytes);};
      const finish=result=>{send(eventFrame(result));if(!abort.signal.aborted)controller.close();};
      void (async()=>{
        try{
          if(abort.signal.aborted){controller.close();return;}
          if(initial.kind!=='idle'||query.waitMs===0||clock()>=deadline){finish(initial);return;}
          send(commentFrame('connected'));
          // Limit iteration count even if a timer or mocked clock stalls.
          const attempts=Math.ceil(query.waitMs/pulseMs)+1;
          for(let index=0;index<attempts;index++){
            if(abort.signal.aborted)return;
            const remaining=Math.max(0,deadline-clock());
            const result=await read(db,actor,storeId,{...query,waitMs:Math.min(pulseMs,remaining)},
              {signal:abort.signal,clock,...(sleep&&{sleep})});
            if(result.kind!=='idle'||clock()>=deadline||index===attempts-1){finish(result);return;}
            send(commentFrame('heartbeat'));
          }
        }catch(error){
          if(!abort.signal.aborted){
            // The HTTP status is already committed. Do not stream arbitrary
            // errors or actor details; the client treats this as HTTP 403.
            finish({kind:error instanceof ApiError&&error.status===403?'access-denied':'unavailable'});
          }
        }finally{release();if(abort.signal.aborted){try{controller.close();}catch{/* Already cancelled. */}}}
      })();
    },
    cancel(){cancel();release();},
  });
  return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform',Vary:'Accept'}});
}
