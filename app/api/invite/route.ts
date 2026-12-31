import {z} from 'zod'
import {validateEmail} from '@/lib/email'
import {caller,fail,privileged,sameOrigin} from '@/lib/server'
export async function POST(req:Request){if(!sameOrigin(req))return fail('Invalid origin',403)
const who=await caller(req);if(!who)return fail('Sign in required',401)
const body=z.object({gym:z.uuid(),email:z.string().min(3).max(254),role:z.enum(['staff','trainer','member']),member:z.uuid().optional()}).safeParse(await req.json().catch(()=>null));if(!body.success)return fail('Invalid invitation',400)
const v=body.data;const emailCheck=validateEmail(v.email);if(!emailCheck.valid)return fail(emailCheck.error||'Invalid email address',400)
const {data:owner}=await who.db.from('gym_users').select('id').eq('gym_id',v.gym).eq('user_id',who.user.id).eq('role','owner').eq('active',true).maybeSingle();if(!owner)return fail('Owner access required',403)
if(v.role==='member'){if(!v.member)return fail('Select a member',400);const {data:m}=await who.db.from('members').select('user_id').eq('gym_id',v.gym).eq('id',v.member).is('user_id',null).maybeSingle();if(!m)return fail('Member already linked or unavailable',409)}
const {data,error}=await privileged().auth.admin.inviteUserByEmail(emailCheck.normalized,{redirectTo:process.env.APP_ORIGIN});if(error)return fail(/already/i.test(error.message)?'An account with this email already exists. Use Assign existing account with its Auth user ID.':'Invitation unavailable. For an existing account, use its verified user ID.',409)
const assigned=await who.db.rpc('gym_command',{g:v.gym,action:'role',p:{role:v.role,user:data.user.id,member:v.member}})
if(assigned.error)return Response.json({error:'Invitation created, but role assignment failed. Retry assignment using the account ID below.',userId:data.user.id,role:v.role,member:v.member||null,retryable:true},{status:409,headers:{'Cache-Control':'no-store'}})
return Response.json({invited:true,userId:data.user.id})}
