import {PDFDocument,type PDFPage,type PDFFont,StandardFonts,rgb} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import subsets from './generated/receipt-fonts.json'
type Script=keyof typeof subsets|'latin'
function script(text:string):Script{if(/\p{Script=Devanagari}/u.test(text))return 'devanagari';if(/\p{Script=Telugu}/u.test(text))return 'telugu';if(/\p{Script=Greek}/u.test(text))return 'greek';if(/\p{Script=Cyrillic}/u.test(text))return 'cyrillic';return (text.codePointAt(0)??0)>255?'latin-ext':'latin'}
function safeWidth(font:PDFFont,text:string,size:number){try{return font.widthOfTextAtSize(text,size)}catch{return null}}
export async function receiptWriter(pdf:PDFDocument,page:PDFPage,strings:unknown[]){
 const clean=strings.map(v=>String(v??'').replace(/[\u0000-\u001f\u007f-\u009f]/g,' '))
 const text=clean.join(' ');const fonts=new Map<Script,PDFFont>();fonts.set('latin',await pdf.embedFont(StandardFonts.Helvetica))
 const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
 if(/[^\x00-\xff]/.test(text)){pdf.registerFontkit(fontkit);const required=new Set(Array.from(segmenter.segment(text),s=>script(s.segment)));for(const s of required){if(s!=='latin')fonts.set(s,await pdf.embedFont(subsets[s],{subset:true}))}}
 return function line(value:unknown,y:number,size=12){const runs:{font:PDFFont;text:string}[]=[]
 for(const {segment} of segmenter.segment(String(value??'').replace(/[\u0000-\u001f\u007f-\u009f]/g,' '))){
  let font=fonts.get(script(segment))||fonts.get('latin')!;let glyph=segment
  if(safeWidth(font,glyph,size)===null){font=fonts.get('latin')!;if(safeWidth(font,glyph,size)===null)glyph='?'}
  const last=runs.at(-1);if(last?.font===font)last.text+=glyph;else runs.push({font,text:glyph})
 }
 const width=runs.reduce((sum,r)=>sum+(safeWidth(r.font,r.text,size)??0),0);const fitted=Math.min(size,size*(y===565?350:420)/Math.max(width,1));let x=40
 for(const r of runs){page.drawText(r.text,{x,y,size:fitted,font:r.font,color:rgb(.08,.2,.17)});x+=r.font.widthOfTextAtSize(r.text,fitted)}
 }
}
