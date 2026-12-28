// Strict, bounded SSE decoder used only for NP POS's authenticated revision
// endpoint. Fetch owns authentication and cancellation; no EventSource token
// is ever placed in a URL. Comments are liveness, not authorization or state.
const maxStreamBytes=16*1024;
const kinds=new Set(['revisions','idle','reset','access-denied','unavailable']);
const fail=()=>new Error('無効な同期ストリームです。');
export const isRevisionStream=response=>String(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase()==='text/event-stream';

export async function readRevisionStream(response,{signal,onBytes}={}){
  if(!isRevisionStream(response)||!response.body?.getReader)throw fail();
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let buffer='',bytes=0,event='',id=null,data=[];
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
  const frame=()=>{
    if(!event&&!data.length&&id===null)return null;
    if(!kinds.has(event)||data.length!==1)throw fail();
    let result;
    try{result=JSON.parse(data[0]);}catch{throw fail();}
    if(!result||typeof result!=='object'||Array.isArray(result)||result.kind!==event)throw fail();
    if(event==='revisions'||event==='idle'){
      if(!Number.isSafeInteger(result.cursor)||result.cursor<0||id!==String(result.cursor))throw fail();
    }else if(id!==null)throw fail();
    if(event==='revisions'&&(!Array.isArray(result.revisions)||result.revisions.length===0||result.revisions.length>64
      ||result.revisions.some((revision,index)=>!Number.isSafeInteger(revision)||revision<=0||revision!==result.cursor-result.revisions.length+index+1)))throw fail();
    // No extra fields are allowed on this private metadata-only channel.
    const allowed=event==='revisions'?['kind','cursor','revisions']:event==='idle'?['kind','cursor']:['kind'];
    if(Object.keys(result).some(key=>!allowed.includes(key)))throw fail();
    return result;
  };
  const line=value=>{
    if(value===''){const result=frame();event='';id=null;data=[];return result;}
    if(value.startsWith(':'))return null;
    const split=value.indexOf(':'),field=split<0?value:value.slice(0,split);
    const valuePart=(split<0?'':value.slice(split+1)).replace(/^ /,'');
    if(field==='event'&&!event)event=valuePart;
    else if(field==='id'&&id===null)id=valuePart;
    else if(field==='data'&&!data.length)data.push(valuePart);
    else throw fail();
    return null;
  };
  const consume=()=>{
    for(let index;(index=buffer.indexOf('\n'))>=0;){
      const piece=buffer.slice(0,index).replace(/\r$/,'');buffer=buffer.slice(index+1);
      const result=line(piece);if(result)return result;
    }
    return null;
  };
  try{
    for(;;){
      if(signal?.aborted)throw fail();
      const {value,done}=await reader.read();
      if(done){buffer+=decoder.decode();const result=consume();if(result)return result;throw fail();}
      bytes+=value.byteLength;if(bytes>maxStreamBytes)throw fail();
      if(value.byteLength)onBytes?.();
      buffer+=decoder.decode(value,{stream:true});const result=consume();if(result)return result;
    }
  }catch{throw fail();}
  finally{signal?.removeEventListener('abort',cancel);cancel();reader.releaseLock();}
}
