import { dailyReportRows, registerCloseRows } from './report-export.mjs';
import { makeStoredZip } from './payroll-pdf.mjs';

export const workbookMime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationship='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelation='http://schemas.openxmlformats.org/package/2006/relationships';
const contentType='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const esc=value=>String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[ch]);
function columnName(index){let name='';for(let n=index+1;n>0;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;}
const textCell=(ref,value,style)=>`<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
function worksheet(rows){
  const columns=rows[0].length;
  if(rows.length>1_048_576||columns>16_384||rows.some(row=>row.length!==columns))throw new Error('Excel出力範囲を絞ってください。');
  const limit=columnName(columns-1)+rows.length;
  const widths=rows[0].map((label,i)=>i===0?15:Math.max(14,Math.min(36,[...String(label)].length*1.5+5)));
  const grid=rows.map((row,i)=>`<row r="${i+1}"${i===0?' ht="30" customHeight="1"':''}>${row.map((value,j)=>{
    const ref=columnName(j)+(i+1);
    if(value==null||value==='')return `<c r="${ref}"${i===0?' s="1"':''}/>`;
    if(typeof value==='number') {if(!Number.isSafeInteger(value))throw new Error('Excelの数値範囲を超えています。');return `<c r="${ref}" s="2" t="n"><v>${value}</v></c>`;}
    const string=String(value);if(string.length>32767)throw new Error('Excelに保存できない長い文字列が含まれています。');
    // All user text is an inline string, never an executable formula.
    return textCell(ref,string,i===0?1:0);
  }).join('')}</row>`).join('');
  return declaration+`<worksheet xmlns="${main}"><dimension ref="A1:${limit}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${grid}</sheetData><autoFilter ref="A1:${limit}"/></worksheet>`;
}
const styles=declaration+`<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Yu Gothic"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Yu Gothic"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF253956"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
export async function buildReportWorkbook(period,storeName) {
  if(!period?.valid||!period.days.length)throw new Error('出力する営業日を指定してください。');
  if(period.days.length>3660)throw new Error('Excel出力は一度に3660営業日以内にしてください。');
  const sheets=[['日報',dailyReportRows(period,storeName)],['レジ締め',registerCloseRows(period,storeName)]];
  const files={
    '[Content_Types].xml':declaration+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${contentType}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${contentType}styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${contentType}worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels':declaration+`<Relationships xmlns="${packageRelation}"><Relationship Id="rId1" Type="${relationship}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':declaration+`<workbook xmlns="${main}" xmlns:r="${relationship}"><sheets>${sheets.map(([name],i)=>`<sheet name="${esc(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':declaration+`<Relationships xmlns="${packageRelation}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${relationship}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${relationship}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml':styles,
    ...Object.fromEntries(sheets.map(([,rows],i)=>[`xl/worksheets/sheet${i+1}.xml`,worksheet(rows)])),
  };
  const archive=await makeStoredZip(Object.entries(files).map(([name,xml])=>({name,blob:new Blob([xml],{type:'application/xml'})})));
  return new Blob([archive],{type:workbookMime});
}
