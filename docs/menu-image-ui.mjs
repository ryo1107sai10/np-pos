import {isProductImage,normalizeProductPhoto} from './product-image.mjs';
export function renderProductImageEditor(item,{escape}){
 const photo=isProductImage(item.productImage)?item.productImage??'':'';
 return `<section class="store-editor-image" data-menu-image><h4>商品写真（任意）</h4><img data-menu-image-preview class="menu-image-preview" ${photo?`src="${escape(photo)}"`:'hidden'} alt="商品写真のプレビュー">
  <label class="field"><span>写真を選択</span><input type="file" data-menu-image-file accept="image/jpeg,image/png,image/webp"></label><input type="hidden" name="store-product-image" value="${escape(photo)}">
  <label class="inline-check"><input type="checkbox" name="store-remove-image">この商品写真を削除する</label>
  <p class="field-help" role="status" data-menu-image-status>幅・高さ256px以内の写真に縮小します。店舗全体の写真は192KiBまで保存できます。</p></section>`;
}
export async function readProductImageInput(input){
 const field=input.closest('[data-menu-image]');
 if(!field||!input.files?.[0]||field.hasAttribute('data-menu-image-processing'))return;
 const status=field.querySelector('[data-menu-image-status]');
 field.setAttribute('data-menu-image-processing','');status.textContent='写真を読み込み中…';input.disabled=true;
 try{
  const photo=await normalizeProductPhoto(input.files[0]);
  field.querySelector('[name=store-product-image]').value=photo;
  field.querySelector('[name=store-remove-image]').checked=false;
  const preview=field.querySelector('[data-menu-image-preview]');preview.src=photo;preview.hidden=false;status.textContent='写真を読み込みました。店舗設定を保存すると反映されます。';
 }catch(error){status.textContent=`写真を読み込めませんでした。 ${error.message}`;}
 finally{field.removeAttribute('data-menu-image-processing');input.disabled=false;input.value='';}
}
export function productImageMarkup(item,escape){
 return item.productImage&&isProductImage(item.productImage)?`<img class="menu-product-image" src="${escape(item.productImage)}" alt="" loading="lazy" decoding="async">`:'';
}
