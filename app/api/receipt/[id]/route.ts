import {PDFDocument} from 'pdf-lib'
import {caller,fail} from '@/lib/server'
import {uuid} from '@/lib/domain'
import {formatReceiptDate} from '@/lib/date'
import {receiptWriter} from '@/lib/receipt-text'
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const who=await caller(req);if(!who)return fail('Sign in required',401)
 const {id}=await params;if(!uuid.safeParse(id).success)return fail('Invalid receipt',400)
 const {data}=await who.db.from('receipts').select('*').eq('id',id).maybeSingle();if(!data)return fail('Receipt unavailable',404)
 const pdf=await PDFDocument.create(),page=pdf.addPage([500,620])
 const s=data.snapshot
 const isDemo=Boolean(data.is_demo||s.demo)
 const verificationStatus=s.amended?'AMENDED / VERIFIED':'CONFIRMED'
 const fields=[['Member',s.name],['Member ID',s.code],['Plan',s.plan],['Amount','INR '+Number(s.amount).toFixed(2)],['Paid by',(s.mode||'').toUpperCase()],['Status',verificationStatus],['Payment date',formatReceiptDate(s.date)],['Valid from',formatReceiptDate(s.start)],['Valid through',formatReceiptDate(s.end)],['Authorized issuer',s.issuer]]
 const line=await receiptWriter(pdf,page,[s.gym,s.address,s.contact,data.receipt_no,s.amended,isDemo?'DEMONSTRATION RECEIPT - NOT VALID FOR FINANCIAL USE':'','Hinopt GymOrbit',...fields.flat()])
 const {rgb}=await import('pdf-lib')
 page.drawRectangle({x:0,y:612,width:500,height:8,color:rgb(0.086,0.549,0.408)})
 if(s.logo){const {data:file}=await who.db.storage.from('gym-private').download(s.logo);if(file){const bytes=await file.arrayBuffer();try{const im=file.type==='image/png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);page.drawImage(im,{x:410,y:540,...im.scaleToFit(55,55)})}catch{/* Preserve receipt if old logo is unreadable. */}}}else{page.drawRectangle({x:420,y:542,width:44,height:44,color:rgb(0.063,0.173,0.145)});page.drawCircle({x:442,y:564,size:13,borderColor:rgb(1,1,1),borderWidth:3.2});page.drawRectangle({x:442,y:562.4,width:14,height:3.2,color:rgb(1,1,1)});page.drawCircle({x:453,y:574,size:3.2,color:rgb(0.408,0.875,0.671)})}
 line(s.gym,565,23);line(s.address,537);line(s.contact,517);line(isDemo?'DEMONSTRATION RECEIPT':'PAYMENT RECEIPT',460,18);line(data.receipt_no,437,11)
 fields.forEach(([label,value],i)=>line(label+'   '+value,392-i*29))
 if(isDemo)line('DEMO ONLY — NOT VALID FOR TAX OR FINANCIAL PURPOSES',88,10)
 if(s.amended)line('Amended '+formatReceiptDate(s.amended),62,11)
 line('Issued via Hinopt GymOrbit',34,9)
 return new Response(new Uint8Array(await pdf.save()).buffer,{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="'+data.receipt_no+'.pdf"','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Authorization, Cookie'}})
}
