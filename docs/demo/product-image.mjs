// Data thumbnails are deliberately bounded to leave room for the full settings
// command (512 KiB) and the store snapshot. Persist normalized JPEG only.
export const productImageMax=20_000;
export const productImagesTotalMax=192*1024;
const prefix='data:image/jpeg;base64,';
const u16=(b,i)=>(b[i]<<8)|b[i+1];
const u32=(b,i)=>b[i]*16777216+b[i+1]*65536+b[i+2]*256+b[i+3];
const le24=(b,i)=>b[i]+b[i+1]*256+b[i+2]*65536;
const text=(b,start,length)=>String.fromCharCode(...b.subarray(start,start+length));
function jpegDimensions(bytes){
 if(bytes.length<20||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
 let i=2,dimensions=null;
 while(i+4<bytes.length){
  if(bytes[i++]!==255)return null;
  while(bytes[i]===255)i++;
  const marker=bytes[i++];
  if(marker===217||marker===216||marker===0||marker===1||(marker>=208&&marker<=215))return null;
  const length=u16(bytes,i);
  if(length<2||i+length>bytes.length-2)return null;
  if([192,194].includes(marker)){
   if(dimensions||length<8||bytes[i+2]!==8)return null;
   const height=u16(bytes,i+3),width=u16(bytes,i+5),components=bytes[i+7];
   if(!height||!width||![1,3].includes(components)||length!==8+3*components)return null;
   dimensions={width,height};
  } else if(marker>=193&&marker<=207&&![196,200,204].includes(marker))return null;
  if(marker===218)return dimensions&&i+length<bytes.length-2?dimensions:null;
  i+=length;
 }
 return null;
}
function imageDimensions(bytes,mime){
 if(mime==='image/jpeg')return jpegDimensions(bytes);
 if(mime==='image/png'){
  if(bytes.length<33||![137,80,78,71,13,10,26,10].every((value,i)=>bytes[i]===value)||u32(bytes,8)!==13||text(bytes,12,4)!=='IHDR')return null;
  return {width:u32(bytes,16),height:u32(bytes,20)};
 }
 if(mime==='image/webp'&&bytes.length>=30&&text(bytes,0,4)==='RIFF'&&text(bytes,8,4)==='WEBP'){
  const kind=text(bytes,12,4);
  if(kind==='VP8X')return {width:le24(bytes,24)+1,height:le24(bytes,27)+1};
  if(kind==='VP8L'&&bytes[20]===47){const bits=(bytes[21]|bytes[22]<<8|bytes[23]<<16|bytes[24]<<24)>>>0;return {width:(bits&16383)+1,height:((bits>>>14)&16383)+1};}
  if(kind==='VP8 '&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42)return {width:(bytes[26]|bytes[27]<<8)&16383,height:(bytes[28]|bytes[29]<<8)&16383};
 }
 return null;
}
const bounded=(dimensions,max)=>dimensions&&dimensions.width>0&&dimensions.height>0&&dimensions.width<=max&&dimensions.height<=max;
export function isProductImage(value){
 if(value===undefined)return true;
 if(typeof value!=='string'||value.length>productImageMax||!value.startsWith(prefix))return false;
 const encoded=value.slice(prefix.length);
 if(!encoded||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))return false;
 try{const decoded=atob(encoded);if(btoa(decoded)!==encoded)return false;const bytes=Uint8Array.from(decoded,char=>char.charCodeAt(0));return Boolean(bounded(jpegDimensions(bytes),512));}catch{return false;}
}
export function validateProductImages(menu){
 return menu.every(item=>isProductImage(item.productImage))&&menu.reduce((sum,item)=>sum+(item.productImage?.length??0),0)<=productImagesTotalMax;
}
export async function normalizeProductPhoto(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024)throw new Error('4MB以下のJPEG・PNG・WebP画像を選択してください。');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(!bounded(imageDimensions(bytes,file.type),4096))throw new Error('縦横4096px以内の正しい画像を選択してください。');
 const bitmap=await createImageBitmap(file);
 try{
  if(!bounded(bitmap,4096))throw new Error('縦横4096px以内の画像を選択してください。');
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d',{alpha:false});
  if(!context)throw new Error('この端末では画像を処理できません。');
  for(const limit of [256,192,128,96]){
   const ratio=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const photo=canvas.toDataURL('image/jpeg',.72);
   if(isProductImage(photo))return photo;
  }
 }finally{bitmap.close();}
 throw new Error('画像の容量を縮小できませんでした。');
}
