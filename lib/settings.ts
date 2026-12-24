import {z} from 'zod'
const origin=z.url().refine(v=>{const u=new URL(v);return u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))})
export function metaSettings(){return z.object({APP_ORIGIN:origin,META_PHONE_NUMBER_ID:z.string().min(1),META_GRAPH_VERSION:z.string().regex(/^v[0-9]+\.[0-9]+$/),META_ACCESS_TOKEN:z.string().min(1),META_APP_SECRET:z.string().min(1),META_VERIFY_TOKEN:z.string().min(1),WHATSAPP_OPERATOR_AUTHORIZED:z.literal('true')}).safeParse(process.env)}

