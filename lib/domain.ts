import {z} from 'zod'
export const uuid=z.uuid()
export const command=z.object({gym:uuid,action:z.enum(['onboard','tenant','subscription','settings','role','member','plan','active','freeze','resume','request','confirm','reject','checkin','reminder','workout','diet','preferences','push','wa_link','closure','announcement','asset','correction','messaging_consent','wa_unlink','att_checkin','att_checkout','att_record','att_correct','wk_template_save','wk_template_delete','wk_plan_save','wk_plan_archive','wk_plan_reassign','wk_log_save','wk_log_feedback','comm_create_conversation','comm_send_message','comm_mark_read','comm_archive','comm_restore','comm_send_renewal_reminder','comm_request_renewal','comm_resolve_renewal_request']),payload:z.record(z.string(),z.unknown())})
export function reminder(phone:string,name:string,days:number,gym:string,price:number){
 if(!/^\+[1-9]\d{7,14}$/.test(phone)) throw Error('International phone number required')
 const when=days<0?'expired '+Math.abs(days)+' days ago':days===0?'expires today':'expires in '+days+' days'
 return 'https://wa.me/'+phone.slice(1)+'?text='+encodeURIComponent('Hi '+name+', your membership at '+gym+' '+when+'. Your renewal amount is INR '+price+'. Reply to the gym for help renewing.')
}
export const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n)
export function csvCell(value:unknown){const s=String(value??'');return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'}
export function validEndpoint(raw:string){try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(u.hostname)}catch{return false}}
export const MAX_PUSH_ATTEMPTS=6
export function notificationJobStatus(job:{status?:string|null;completed_at?:string|null;attempts?:number|null}):string{
 if(typeof job.status==='string'&&job.status.trim())return job.status.trim().toLowerCase()
 if(job.completed_at)return 'delivered'
 const attempts=typeof job.attempts==='number'&&Number.isFinite(job.attempts)?Math.max(0,job.attempts):0
 if(attempts>=MAX_PUSH_ATTEMPTS)return 'failed'
 if(attempts>0)return 'retrying'
 return 'pending'
}
