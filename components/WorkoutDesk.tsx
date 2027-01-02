'use client'
import {useCallback,useEffect,useMemo,useState} from 'react'
import {Archive,CheckCircle2,Clock,Dumbbell,FileText,Pause,Play,Plus,RotateCcw,Trash2,UserCheck} from 'lucide-react'
import {act,browser} from '@/lib/browser'
import {formatDate,formatWeekday} from '@/lib/date'
import {parseDietMeals} from '@/lib/nutrition'
import type {Context,Member} from '@/lib/model'
import {DAYS_OF_WEEK,STARTER_TEMPLATES,type ExerciseType,type WorkoutDay,type WorkoutExercise} from '@/lib/workout-templates'
import {Empty,Fields,Modal,Pill,Skeleton} from './Common'

interface WorkoutPlanRow{
  id:string;member_id:string;trainer_id:string;title:string;goal?:string;experience_level?:string;
  start_date?:string;end_date?:string|null;weekly_days?:number;status?:string;feedback?:string;
  content:Record<string,unknown>[];updated_at:string
}
interface DietPlanRow{id:string;member_id:string;trainer_id:string;title:string;content:Record<string,string>[];attachment:string|null;updated_at:string}
interface TemplateRow{id:string;name:string;goal:string;experience_level:string;weekly_days:number;schedule:WorkoutDay[];is_sample:boolean;created_by:string}
interface SetEntry{set_number:number;target_reps:string;actual_reps:string;weight:string;completed:boolean}
interface CompletedEx{order:number;name:string;completed:boolean;actual_sets:string;actual_reps:string;actual_weight:string;completed_sets?:SetEntry[]}
function buildInitialSets(ex:WorkoutExercise):SetEntry[]{
  const count=Math.max(1,Math.min(12,Number.parseInt(String(ex.sets||'3'),10)||3))
  const target=ex.reps||(ex.duration_seconds?`${ex.duration_seconds}s`:'10')
  return Array.from({length:count},(_,i)=>({set_number:i+1,target_reps:target,actual_reps:target,weight:ex.weight||'',completed:false}))
}
interface WorkoutLogRow{id:string;plan_id:string;member_id:string;session_date:string;day_of_week:string;status:'in_progress'|'completed';completed_exercises:CompletedEx[];notes:string;trainer_feedback:string;completed_at:string|null}
interface StaffInfo{user_id:string;role:string;active:boolean;full_name:string}

function normalizeDays(raw:Record<string,unknown>[]):WorkoutDay[]{
  const map=new Map<string,WorkoutDay>()
  for(const item of raw||[]){
    const dName=String(item.day||'')
    if(!dName)continue
    if(Array.isArray(item.exercises)){
      map.set(dName,{
        day:dName,
        focus:String(item.focus||'Training'),
        duration_minutes:Number(item.duration_minutes||45),
        warmup:String(item.warmup||''),
        rest_day:Boolean(item.rest_day),
        cooldown:String(item.cooldown||''),
        notes:String(item.notes||''),
        exercises:(item.exercises as WorkoutExercise[]).map((e,idx)=>({...e,order:e.order||idx+1,type:(e.type||'strength') as ExerciseType}))
      })
    }else if(item.exercise){
      map.set(dName,{
        day:dName,focus:String(item.exercise),duration_minutes:45,warmup:'',rest_day:false,cooldown:'',notes:String(item.instructions||''),
        exercises:[{name:String(item.exercise),muscle_group:'General',order:1,type:'strength',sets:String(item.sets||'3'),reps:String(item.repetitions||'10'),rest_seconds:Number(item.rest)||60,instructions:String(item.instructions||'')}]
      })
    }
  }
  return DAYS_OF_WEEK.map(d=>map.get(d)||{day:d,focus:'Rest & Recovery',duration_minutes:0,warmup:'',rest_day:true,cooldown:'',notes:'',exercises:[]})
}

export function WorkoutDesk(c:Context){
  const {gym,role,run,revision}=c
  const owner=role==='owner',trainer=role==='trainer',member=role==='member'
  const [tab,setTab]=useState<'plans'|'templates'|'diet'|'progress'>('plans')
  const [members,setMembers]=useState<Member[]>([])
  const [trainers,setTrainers]=useState<StaffInfo[]>([])
  const [plans,setPlans]=useState<WorkoutPlanRow[]>([])
  const [diets,setDiets]=useState<DietPlanRow[]>([])
  const [templates,setTemplates]=useState<TemplateRow[]>([])
  const [logs,setLogs]=useState<WorkoutLogRow[]>([])
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [planErr,setPlanErr]=useState('')
  const [modal,setModal]=useState<''|'plan'|'template'|'diet'|'reassign'|'feedback'>('')
  const [selectedMemberId,setSelectedMemberId]=useState('')
  const [editingPlan,setEditingPlan]=useState<WorkoutPlanRow|null>(null)
  const [editingTpl,setEditingTpl]=useState<TemplateRow|null>(null)
  const [feedbackLog,setFeedbackLog]=useState<WorkoutLogRow|null>(null)
  const [dietFile,setDietFile]=useState<File|null>(null)

  // Plan editor state
  const [pTitle,setPTitle]=useState('')
  const [pGoal,setPGoal]=useState('general_fitness')
  const [pLevel,setPLevel]=useState<'beginner'|'intermediate'|'advanced'>('beginner')
  const [pStart,setPStart]=useState('')
  const [pEnd,setPEnd]=useState('')
  const [pDaysCount,setPDaysCount]=useState(3)
  const [pSchedule,setPSchedule]=useState<WorkoutDay[]>(()=>normalizeDays([]))
  const [activeDayIdx,setActiveDayIdx]=useState(0)

  // Member interactive checklist & rest timer
  const tz=gym.timezone||'Asia/Kolkata'
  const todayLocal=useMemo(()=>new Intl.DateTimeFormat('en-CA',{timeZone:tz}).format(new Date()),[tz])
  const todayName=useMemo(()=>new Intl.DateTimeFormat('en-US',{timeZone:tz,weekday:'long'}).format(new Date()),[tz])
  const [memberDay,setMemberDay]=useState(todayName)
  const [dietDay,setDietDay]=useState(todayName)
  const [dietFormDay,setDietFormDay]=useState('Monday')
  const [dietDraft,setDietDraft]=useState<Record<string,Record<string,string>>>({})
  const [dietMemberId,setDietMemberId]=useState('')
  const [dietTitle,setDietTitle]=useState('')
  const [sessionExercises,setSessionExercises]=useState<CompletedEx[]>([])
  const [sessionNotes,setSessionNotes]=useState('')
  const [timerSec,setTimerSec]=useState(0)
  const [timerTotal,setTimerTotal]=useState(60)
  const [timerEndAt,setTimerEndAt]=useState<number|null>(null)
  const [timerRunning,setTimerRunning]=useState(false)

  // Timestamp-based countdown so timer stays accurate if app is minimized or backgrounded.
  useEffect(()=>{
    if(!timerRunning||timerEndAt===null)return
    const tick=()=>{
      const left=Math.max(0,Math.ceil((timerEndAt-Date.now())/1000))
      setTimerSec(left)
      if(left<=0){
        setTimerRunning(false)
        setTimerEndAt(null)
        try{if(navigator.vibrate)navigator.vibrate([120,80,120])}catch{}
      }
    }
    tick()
    const id=setInterval(tick,500)
    return()=>clearInterval(id)
  },[timerRunning,timerEndAt])
  const startTimer=(seconds:number)=>{const s=Math.max(1,seconds);setTimerSec(s);setTimerTotal(Math.max(timerTotal,s));setTimerEndAt(Date.now()+s*1000);setTimerRunning(true)}
  const pauseTimer=()=>{if(timerEndAt!==null)setTimerSec(Math.max(0,Math.ceil((timerEndAt-Date.now())/1000)));setTimerRunning(false);setTimerEndAt(null)}

  const load=useCallback(async()=>{
    setBusy(true);setError('')
    try{
      const db=browser()
      const [mRes,wRes,dRes,lRes,tRes,sRes]=await Promise.all([
        db.from('member_directory').select('id,full_name,member_code,trainer_id,membership_status').eq('gym_id',gym.id).order('full_name'),
        db.from('workout_plans').select('*').eq('gym_id',gym.id).order('updated_at',{ascending:false}),
        db.from('diet_plans').select('*').eq('gym_id',gym.id).order('updated_at',{ascending:false}),
        db.from('workout_logs').select('*').eq('gym_id',gym.id).order('session_date',{ascending:false}).limit(60),
        (owner||trainer)?db.from('workout_templates').select('*').eq('gym_id',gym.id).order('name'):Promise.resolve({data:[],error:null}),
        owner?db.rpc('gym_staff_directory',{g:gym.id}):Promise.resolve({data:[],error:null})
      ])
      if(mRes.error)throw mRes.error
      if(wRes.error)throw wRes.error
      if(dRes.error)throw dRes.error
      const mList=(mRes.data||[]) as Member[]
      setMembers(mList)
      setPlans((wRes.data||[]) as WorkoutPlanRow[])
      setDiets((dRes.data||[]) as DietPlanRow[])
      setLogs((lRes.data||[]) as WorkoutLogRow[])
      setTemplates((tRes.data||[]) as TemplateRow[])
      setTrainers(((sRes.data||[]) as StaffInfo[]).filter(x=>x.role==='trainer'&&x.active))
    }catch(e){
      setError((e as Error).message||'Unable to load training plans.')
    }finally{
      setBusy(false)
    }
  },[gym.id,owner,trainer])

  useEffect(()=>{let ok=true;Promise.resolve().then(()=>{if(ok)void load()});return()=>{ok=false}},[load,revision])

  const memberName=(id:string)=>members.find(m=>m.id===id)?.full_name||'Member'
  const activePlans=useMemo(()=>plans.filter(p=>(p.status||'active')==='active'),[plans])
  const archivedPlans=useMemo(()=>plans.filter(p=>p.status==='archived'),[plans])
  const myActivePlan=member?activePlans[0]||null:null

  const memberSchedule=useMemo(()=>myActivePlan?normalizeDays(myActivePlan.content):[],[myActivePlan])
  const activeDayObj=memberSchedule.find(d=>d.day===memberDay)||memberSchedule[0]

  useEffect(()=>{
    if(!member||!myActivePlan||!activeDayObj)return
    let ok=true
    const existingLog=logs.find(l=>l.plan_id===myActivePlan.id&&l.session_date===todayLocal&&l.day_of_week===activeDayObj.day)
    Promise.resolve().then(()=>{
      if(!ok)return
      if(existingLog){
        setSessionExercises((existingLog.completed_exercises||[]).map((ex,idx)=>{
          const planEx=activeDayObj.exercises[idx]
          return {...ex,completed_sets:Array.isArray(ex.completed_sets)&&ex.completed_sets.length>0?ex.completed_sets:(planEx?buildInitialSets(planEx):undefined)}
        }))
        setSessionNotes(existingLog.notes||'')
      }else{
        setSessionExercises(activeDayObj.exercises.map(ex=>({
          order:ex.order,name:ex.name,completed:false,
          actual_sets:ex.sets||'',actual_reps:ex.reps||(ex.duration_seconds?`${ex.duration_seconds}s`:''),actual_weight:ex.weight||'',
          completed_sets:buildInitialSets(ex),
        })))
        setSessionNotes('')
      }
    })
    return()=>{ok=false}
  },[member,myActivePlan,activeDayObj,logs,todayLocal])

  function openPlanEditor(memberId:string,existing?:WorkoutPlanRow|null){
    setSelectedMemberId(memberId)
    setEditingPlan(existing||null)
    setPTitle(existing?.title||'')
    setPGoal(existing?.goal||'general_fitness')
    setPLevel((existing?.experience_level as 'beginner'|'intermediate'|'advanced')||'beginner')
    setPStart(existing?.start_date||todayLocal)
    setPEnd(existing?.end_date||'')
    setPDaysCount(existing?.weekly_days||3)
    const sched=normalizeDays(existing?.content||[])
    if(!existing&&sched[0]){
      sched[0]={...sched[0],focus:'Full-Body Training',rest_day:false,exercises:[{name:'',muscle_group:'General',order:1,type:'strength',sets:'3',reps:'10',rest_seconds:60}]}
    }
    setPSchedule(sched)
    setActiveDayIdx(0)
    setModal('plan')
  }

  function applyStarterTemplate(key:string){
    const custom=templates.find(t=>t.id===key)
    if(custom){
      setPTitle(custom.name);setPGoal(custom.goal);setPLevel((custom.experience_level as 'beginner'|'intermediate'|'advanced')||'beginner');setPDaysCount(custom.weekly_days);setPSchedule(normalizeDays(custom.schedule as unknown as Record<string,unknown>[]))
      return
    }
    const starter=STARTER_TEMPLATES.find(t=>t.key===key)
    if(starter){
      setPTitle(starter.name);setPGoal(starter.goal);setPLevel(starter.experience_level);setPDaysCount(starter.weekly_days);setPSchedule(starter.schedule)
    }
  }

  function updateDayField<K extends keyof WorkoutDay>(idx:number,field:K,val:WorkoutDay[K]){
    setPSchedule(prev=>prev.map((d,i)=>i===idx?{...d,[field]:val}:d))
  }

  function addExercise(dayIdx:number){
    setPSchedule(prev=>prev.map((d,i)=>i===dayIdx?{...d,rest_day:false,exercises:[...d.exercises,{name:'',muscle_group:'',order:d.exercises.length+1,type:'strength',sets:'3',reps:'10',rest_seconds:60}]}:d))
  }

  function updateExercise(dayIdx:number,exIdx:number,patch:Partial<WorkoutExercise>){
    setPSchedule(prev=>prev.map((d,i)=>i===dayIdx?{...d,exercises:d.exercises.map((e,j)=>j===exIdx?{...e,...patch}:e)}:d))
  }

  function removeExercise(dayIdx:number,exIdx:number){
    setPSchedule(prev=>prev.map((d,i)=>i===dayIdx?{...d,exercises:d.exercises.filter((_,j)=>j!==exIdx).map((e,k)=>({...e,order:k+1}))}:d))
  }

  const progressStats=useMemo(()=>{
    const completed=logs.filter(l=>l.status==='completed').length
    const inProgress=logs.filter(l=>l.status==='in_progress').length
    const targetSessions=myActivePlan?.weekly_days||(activePlans[0]?.weekly_days||3)
    const weekAgo=new Date(new Date(`${todayLocal}T00:00:00Z`).getTime()-7*86400000).toISOString().slice(0,10)
    const weekCompleted=logs.filter(l=>l.status==='completed'&&l.session_date>=weekAgo).length
    const pct=Math.min(100,Math.round((weekCompleted/Math.max(1,targetSessions))*100))
    const missed=Math.max(0,targetSessions-weekCompleted)
    return {completed,inProgress,weekCompleted,pct,missed}
  },[logs,myActivePlan,activePlans,todayLocal])

  return <>
    <div className="eyebrow">{gym.name}</div>
    <div className="titlebar">
      <div><h1>{member?'My workout & diet':'Workout & diet scheduling'}</h1><p>{member?'Track daily exercises, log sets/reps, and view trainer feedback.':'Create reusable templates, assign personalized plans, and review completion.'}</p></div>
      {(owner||trainer)&&<div className="actions">
        <button className="primary" onClick={()=>openPlanEditor('',null)}><Plus size={15}/>Edit weekly schedule</button>
        <button className="subtle" onClick={()=>{setEditingTpl(null);setPTitle('');setPGoal('general_fitness');setPLevel('beginner');setPDaysCount(3);setPSchedule(normalizeDays([]));setModal('template')}}>New template</button>
        <button className="subtle" onClick={()=>setModal('diet')}>Edit diet schedule</button>
        {owner&&<button className="subtle" onClick={()=>setModal('reassign')}><UserCheck size={15}/>Reassign trainer</button>}
      </div>}
    </div>

    {error&&<div role="alert" className="error">{error}</div>}

    <div className="seg-nav" role="tablist" aria-label="Training sections">
      <button role="tab" aria-selected={tab==='plans'} className={tab==='plans'?'active':''} onClick={()=>setTab('plans')}>Workout</button>
      <button role="tab" aria-selected={tab==='diet'} className={tab==='diet'?'active':''} onClick={()=>setTab('diet')}>Nutrition</button>
      <button role="tab" aria-selected={tab==='progress'} className={tab==='progress'?'active':''} onClick={()=>setTab('progress')}>Progress</button>
      {(owner||trainer)&&<button role="tab" aria-selected={tab==='templates'} className={tab==='templates'?'active':''} onClick={()=>setTab('templates')}>Templates ({STARTER_TEMPLATES.length+templates.length})</button>}
    </div>

    {busy?<Skeleton rows={4} label="Loading schedules…"/>:<>
      {tab==='plans'&&member&&(myActivePlan?<>
        <article>
          <div className="split">
            <div><h2>{myActivePlan.title}</h2><small>{myActivePlan.goal} · {myActivePlan.experience_level} · {myActivePlan.weekly_days} days/week · {formatDate(myActivePlan.start_date,tz)}{myActivePlan.end_date?' to '+formatDate(myActivePlan.end_date,tz):''}</small></div>
            <Pill value={myActivePlan.status||'active'}/>
          </div>
          {myActivePlan.feedback&&<div className="notice"><strong>Trainer note:</strong> {myActivePlan.feedback}</div>}
          <div className="wk-strip" role="tablist" aria-label="Workout week">
            {memberSchedule.map(d=><button key={d.day} role="tab" aria-selected={memberDay===d.day} className={(memberDay===d.day?'selected':'')+(!d.rest_day?' has-data':'')} onClick={()=>setMemberDay(d.day)}><span>{d.day.slice(0,3)}</span><i className="wk-dot" aria-hidden="true"/></button>)}
          </div>
          {activeDayObj&&(activeDayObj.rest_day?<Empty>{activeDayObj.day}: {activeDayObj.focus} (Rest day)</Empty>:<>
            <div className="split">
              <div><h3>{activeDayObj.day} — {activeDayObj.focus}</h3><small>{activeDayObj.duration_minutes} min · {activeDayObj.exercises.length} exercises · {sessionExercises.filter(s=>s.completed).length}/{activeDayObj.exercises.length} completed</small></div>
            </div>
            {(activeDayObj.warmup||activeDayObj.notes)&&<details className="section-details"><summary>Warm-up &amp; instructions</summary>{activeDayObj.warmup&&<p><b>Warm-up:</b> {activeDayObj.warmup}</p>}{activeDayObj.notes&&<p>{activeDayObj.notes}</p>}</details>}
            <div className="rest-timer-card">
              <div className="timer-ring" role="timer" aria-label={`Rest timer ${timerSec} seconds remaining`} style={{width:62,height:62}}>
                <svg width={62} height={62} viewBox="0 0 62 62">
                  <circle cx={31} cy={31} r={27} fill="none" stroke="var(--line)" strokeWidth={5}/>
                  <circle className="timer-ring-progress" cx={31} cy={31} r={27} fill="none" strokeWidth={5} strokeDasharray={2*Math.PI*27} strokeDashoffset={2*Math.PI*27*(1-(timerTotal>0&&timerSec>0?Math.min(1,timerSec/timerTotal):0))} strokeLinecap="round" transform="rotate(-90 31 31)"/>
                </svg>
                <span>{timerSec}s</span>
              </div>
              <div style={{flex:1,minWidth:110}}><b>Rest timer</b><small>{timerRunning?'Counting down':timerSec>0?'Paused':'Ready'}</small></div>
              <div className="actions">
                <button type="button" onClick={()=>timerRunning?pauseTimer():startTimer(timerSec>0?timerSec:60)}>{timerRunning?<><Pause size={13}/>Pause</>:<><Play size={13}/>{timerSec>0?'Resume':'Start'}</>}</button>
                <button type="button" onClick={()=>startTimer(timerSec+15)}>+15s</button>
                <button type="button" onClick={()=>{pauseTimer();setTimerSec(60);setTimerTotal(60)}}><RotateCcw size={13}/>Reset</button>
                {timerSec>0&&<button type="button" className="subtle" onClick={()=>{pauseTimer();setTimerSec(0)}}>Skip</button>}
              </div>
            </div>
            {activeDayObj.exercises.map((ex,idx)=>{
              const state=sessionExercises[idx]||{order:ex.order,name:ex.name,completed:false,actual_sets:ex.sets||'',actual_reps:ex.reps||'',actual_weight:ex.weight||'',completed_sets:buildInitialSets(ex)}
              const sets=Array.isArray(state.completed_sets)&&state.completed_sets.length>0?state.completed_sets:buildInitialSets(ex)
              const doneSets=sets.filter(st=>st.completed).length
              const updateSet=(sIdx:number,patch:Partial<SetEntry>)=>{
                setSessionExercises(prev=>prev.map((item,j)=>{
                  if(j!==idx)return item
                  const base=Array.isArray(item.completed_sets)&&item.completed_sets.length>0?item.completed_sets:buildInitialSets(ex)
                  const nextSets=base.map((st,k)=>k===sIdx?{...st,...patch}:st)
                  const allDone=nextSets.every(st=>st.completed)
                  const lastDone=nextSets.filter(st=>st.completed).slice(-1)[0]||nextSets[0]
                  return {...item,completed_sets:nextSets,completed:allDone,actual_sets:String(nextSets.filter(st=>st.completed).length||nextSets.length),actual_reps:lastDone?.actual_reps||item.actual_reps,actual_weight:lastDone?.weight||item.actual_weight}
                }))
              }
              return <details className="ex-card" key={idx} open={!state.completed}>
                <summary>
                  <span className={'ex-num'+(state.completed?' done':'')}>{String(ex.order).padStart(2,'0')}</span>
                  <div style={{flex:1,minWidth:0}}><b>{ex.name}</b><small>{ex.muscle_group} · Target: {ex.sets||'—'} × {ex.reps||'—'} · {doneSets}/{sets.length} sets{ex.rest_seconds?` · Rest ${ex.rest_seconds}s`:''}</small></div>
                  <span className={state.completed?'pill completed':'pill neu'}>{state.completed?'Done':'Pending'}</span>
                </summary>
                <div className="ex-card-body">
                  {ex.instructions&&<small>{ex.instructions}</small>}
                  <div className="scroll">
                    <table className="set-table">
                      <thead><tr><th>Set</th><th>Target</th><th>Actual reps</th><th>Weight (kg)</th><th>Done</th></tr></thead>
                      <tbody>{sets.map((st,sIdx)=><tr key={st.set_number}>
                        <td><b>{st.set_number}</b></td>
                        <td><small>{st.target_reps}</small></td>
                        <td><input aria-label={`Set ${st.set_number} reps for ${ex.name}`} value={st.actual_reps} onChange={e=>updateSet(sIdx,{actual_reps:e.target.value})}/></td>
                        <td><input aria-label={`Set ${st.set_number} weight for ${ex.name}`} placeholder="kg" value={st.weight} onChange={e=>updateSet(sIdx,{weight:e.target.value})}/></td>
                        <td><input type="checkbox" aria-label={`Complete set ${st.set_number} for ${ex.name}`} checked={st.completed} onChange={e=>updateSet(sIdx,{completed:e.target.checked})}/></td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                  <div className="actions">
                    <label className="inline-check"><input type="checkbox" checked={state.completed} onChange={e=>setSessionExercises(prev=>prev.map((s,j)=>j===idx?{...s,completed:e.target.checked,completed_sets:sets.map(st=>({...st,completed:e.target.checked}))}:s))}/>Mark all sets complete</label>
                    {ex.rest_seconds?<button type="button" className="subtle" onClick={()=>{setTimerTotal(ex.rest_seconds!);startTimer(ex.rest_seconds!)}}>Start {ex.rest_seconds}s rest</button>:null}
                  </div>
                </div>
              </details>
            })}
            <label>Session notes<input value={sessionNotes} onChange={e=>setSessionNotes(e.target.value)} placeholder="How did today’s session feel?"/></label>
            <div className="actions">
              <button onClick={()=>run(async()=>{await act(gym.id,'wk_log_save',{id:myActivePlan.id,session_date:todayLocal,day_of_week:activeDayObj.day,status:'in_progress',completed_exercises:sessionExercises,notes:sessionNotes});await load()},'Partial workout saved')}>Save partial progress</button>
              <button className="primary" onClick={()=>run(async()=>{await act(gym.id,'wk_log_save',{id:myActivePlan.id,session_date:todayLocal,day_of_week:activeDayObj.day,status:'completed',completed_exercises:sessionExercises,notes:sessionNotes});await load()},'Workout session completed')}><CheckCircle2 size={15}/>Complete workout</button>
            </div>
          </>)}
        </article>
      </>:<article><Empty>No active workout plan assigned yet. Ask your trainer to assign one.</Empty></article>)}

      {tab==='plans'&&(owner||trainer)&&<>
        <article>
          <h2>Active member workout plans ({activePlans.length})</h2>
          {activePlans.length>0?<><div className="scroll desktop-table"><table><thead><tr><th>Plan</th><th>Member</th><th>Goal</th><th>Schedule</th><th>Period</th><th className="num-col">Actions</th></tr></thead><tbody>{activePlans.map(p=><tr key={p.id}><td><b>{p.title}</b></td><td>{memberName(p.member_id)}</td><td>{(p.goal||'general_fitness').replace(/_/g,' ')}</td><td>{p.weekly_days||3}d/wk · {p.experience_level||'beginner'}</td><td>{formatDate(p.start_date,tz)}{p.end_date?' – '+formatDate(p.end_date,tz):''}</td><td className="num-col"><div className="actions" style={{justifyContent:'flex-end'}}><button className="subtle" onClick={()=>openPlanEditor(p.member_id,p)}>Edit</button><button className="subtle" onClick={()=>run(async()=>{await act(gym.id,'wk_plan_archive',{id:p.id});await load()},'Workout plan archived')}><Archive size={14}/>Archive</button></div></td></tr>)}</tbody></table></div><div className="member-cards-mobile">{activePlans.map(p=><div className="m-card" key={'wpm-'+p.id}><div className="m-card-head"><b>{p.title}</b><span className="pill ok">{p.weekly_days||3}d/wk</span></div><div className="m-card-meta"><span>{memberName(p.member_id)}</span><span>{(p.goal||'general_fitness').replace(/_/g,' ')}</span><span>{formatDate(p.start_date,tz)}</span></div><div className="m-card-actions"><button className="subtle" onClick={()=>openPlanEditor(p.member_id,p)}>Edit</button><button className="subtle" onClick={()=>run(async()=>{await act(gym.id,'wk_plan_archive',{id:p.id});await load()},'Workout plan archived')}><Archive size={14}/>Archive</button></div></div>)}</div></>:<Empty>No active workout plans assigned yet.</Empty>}
        </article>
        {archivedPlans.length>0&&<article>
          <h3>Archived plans ({archivedPlans.length})</h3>
          {archivedPlans.map(p=><div className="line" key={p.id}><span>{p.title} · {memberName(p.member_id)}</span><Pill value="inactive"/></div>)}
        </article>}
      </>}

      {tab==='templates'&&(owner||trainer)&&<>
        <article>
          <h2>Custom gym templates ({templates.length})</h2>
          {templates.map(t=><div className="record" key={t.id}>
            <div><b>{t.name}</b><small>{t.goal} · {t.experience_level} · {t.weekly_days} days/week</small></div>
            <button onClick={()=>{openPlanEditor(members[0]?.id||'',null);applyStarterTemplate(t.id)}}>Assign to member</button>
            <button onClick={()=>run(async()=>{await act(gym.id,'wk_template_delete',{id:t.id});await load()},'Template deleted')}><Trash2 size={14}/></button>
          </div>)}
          {!templates.length&&<Empty>No custom templates saved yet. Save one from a starter template below.</Empty>}
        </article>
        <article>
          <h2>Starter templates ({STARTER_TEMPLATES.length})</h2>
          {STARTER_TEMPLATES.map(t=><div className="record" key={t.key}>
            <div><b>{t.name}</b><small>{t.goal} · {t.experience_level} · {t.weekly_days} days/week</small></div>
            <button onClick={()=>{openPlanEditor(members[0]?.id||'',null);applyStarterTemplate(t.key)}}>Customize &amp; assign</button>
            <button onClick={()=>run(async()=>{await act(gym.id,'wk_template_save',{name:t.name,goal:t.goal,experience_level:t.experience_level,weekly_days:t.weekly_days,schedule:t.schedule,is_sample:true});await load()},'Saved to gym templates')}>Save copy</button>
          </div>)}
        </article>
      </>}

      {tab==='diet'&&<article>
        {diets.length===0?<Empty>No nutrition plan assigned yet.</Empty>:diets.map((d,di)=>{
          const dayMap=new Map(d.content.map(e=>[e.day,e]))
          const assignedCount=DAYS_OF_WEEK.filter(day=>parseDietMeals(dayMap.get(day)).length>0).length
          const meals=di===0?parseDietMeals(dayMap.get(dietDay)):[]
          return <div className="diet-plan-card" key={d.id}>
            <div className="split">
              <div><h2>{d.title}{!member?` · ${memberName(d.member_id)}`:''}</h2><small>{assignedCount} / 7 days assigned · Updated {formatDate(d.updated_at,tz)}</small></div>
              <span className={di===0?'pill active':'pill'}>{di===0?'Current':'Previous'}</span>
            </div>
            {d.attachment&&<div className="action-group"><button className="subtle" onClick={()=>run(async()=>{const res=await browser().storage.from('gym-private').download(d.attachment!);if(res.error)throw res.error;const a=document.createElement('a');a.href=URL.createObjectURL(res.data);a.download='diet-schedule.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)},'Attachment downloaded')}><FileText size={14}/>Download nutrition PDF</button></div>}
            {di===0?<>
              <div className="wk-strip" role="tablist" aria-label="Nutrition week">
                {DAYS_OF_WEEK.map(day=>{const has=parseDietMeals(dayMap.get(day)).length>0;return <button key={day} role="tab" aria-selected={dietDay===day} className={(dietDay===day?'selected':'')+(has?' has-data':'')} onClick={()=>setDietDay(day)}><span>{day.slice(0,3)}</span><i className="wk-dot" aria-hidden="true"/></button>})}
              </div>
              {meals.length>0?<div className="meal-timeline">{meals.map((m,mi)=><div className="meal-node" key={m.key}><span className="meal-marker">{mi+1}</span><h4>{m.label}</h4><p>{m.text}</p></div>)}</div>:<Empty>No meals assigned for {dietDay}.</Empty>}
            </>:<details className="section-details"><summary>View previous plan days ({assignedCount})</summary>{DAYS_OF_WEEK.filter(day=>parseDietMeals(dayMap.get(day)).length>0).map(day=><div className="line" key={day}><b>{day}</b><small>{parseDietMeals(dayMap.get(day)).map(m=>m.label).join(', ')}</small></div>)}</details>}
          </div>
        })}
      </article>}

      {tab==='progress'&&<>
        <div className="metrics">
          <div className="metric"><Dumbbell size={18}/><small>Weekly completion</small><strong>{progressStats.pct}%</strong></div>
          <div className="metric"><CheckCircle2 size={18}/><small>Sessions completed</small><strong>{progressStats.completed}</strong></div>
          <div className="metric"><Clock size={18}/><small>In progress</small><strong>{progressStats.inProgress}</strong></div>
          <div className="metric"><RotateCcw size={18}/><small>Missed this week</small><strong>{progressStats.missed}</strong></div>
        </div>
        <article>
          <h2>Workout history &amp; feedback</h2>
          {logs.map(l=>{const actualDay=formatWeekday(l.session_date,tz);const differs=actualDay&&l.day_of_week&&actualDay.toLowerCase()!==l.day_of_week.toLowerCase();return <div className="record" key={l.id}>
            <div>
              <b>{memberName(l.member_id)} · {actualDay||l.day_of_week} ({formatDate(l.session_date,tz)})</b> <Pill value={l.status}/>
              <small>{differs?`Plan template: ${l.day_of_week} · `:''}{l.completed_exercises.filter(e=>e.completed).length}/{l.completed_exercises.length} exercises{l.notes?' · Note: '+l.notes:''}{l.trainer_feedback?' · Feedback: '+l.trainer_feedback:''}</small>
            </div>
            {(owner||trainer)&&<button onClick={()=>{setFeedbackLog(l);setModal('feedback')}}>Record feedback</button>}
          </div>})}
          {!logs.length&&<Empty>No workout sessions logged yet.</Empty>}
        </article>
      </>}
    </>}

    {modal==='plan'&&<Modal title={editingPlan?'Edit workout plan':'Create workout plan'} close={()=>setModal('')}>
      {!members.length?<Empty>No assigned members available.</Empty>:<div className="fields">
        <label htmlFor="wk-member">Member</label><select id="wk-member" required value={selectedMemberId} onChange={e=>{setSelectedMemberId(e.target.value);setPlanErr('')}}><option value="">Select a member…</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_code}</option>)}</select>
        <label>Load starter or gym template<select defaultValue="" onChange={e=>{if(e.target.value)applyStarterTemplate(e.target.value)}}><option value="">Choose a template…</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name} (Gym)</option>)}{STARTER_TEMPLATES.map(t=><option key={t.key} value={t.key}>{t.name}</option>)}</select></label>
        <label htmlFor="wk-plan-title">Plan title</label><input id="wk-plan-title" value={pTitle} onChange={e=>setPTitle(e.target.value)} placeholder="e.g. Strength Foundations" required/>
        <div className="cols">
          <label>Goal<select value={pGoal} onChange={e=>setPGoal(e.target.value)}><option value="general_fitness">General fitness</option><option value="strength">Strength</option><option value="muscle_gain">Muscle gain</option><option value="fat_loss">Fat loss</option><option value="endurance">Endurance</option><option value="mobility">Mobility &amp; recovery</option></select></label>
          <label>Experience level<select value={pLevel} onChange={e=>setPLevel(e.target.value as typeof pLevel)}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
        </div>
        <div className="cols">
          <label>Start date<input type="date" value={pStart} onChange={e=>setPStart(e.target.value)}/></label>
          <label>End date<input type="date" value={pEnd} onChange={e=>setPEnd(e.target.value)}/></label>
          <label>Days/week<input type="number" min={1} max={7} value={pDaysCount} onChange={e=>setPDaysCount(Number(e.target.value)||3)}/></label>
        </div>
        <div className="filters">{DAYS_OF_WEEK.map((d,i)=><button type="button" key={d} className={activeDayIdx===i?'primary':''} onClick={()=>setActiveDayIdx(i)}>{d.slice(0,3)}</button>)}</div>
        {pSchedule[activeDayIdx]&&<div className="fields">
          <label className="sim-check"><input type="checkbox" checked={pSchedule[activeDayIdx].rest_day} onChange={e=>updateDayField(activeDayIdx,'rest_day',e.target.checked)}/>Rest day</label>
          <label>Training focus<input value={pSchedule[activeDayIdx].focus} onChange={e=>updateDayField(activeDayIdx,'focus',e.target.value)}/></label>
          {!pSchedule[activeDayIdx].rest_day&&<>
            <label>Warm-up instructions<input value={pSchedule[activeDayIdx].warmup} onChange={e=>updateDayField(activeDayIdx,'warmup',e.target.value)}/></label>
            {pSchedule[activeDayIdx].exercises.map((ex,exIdx)=><div className="ex-grid" key={exIdx}>
              <label className="ex-name">{pSchedule[activeDayIdx].day+' · exercise'}<input placeholder="Exercise name" value={ex.name} onChange={e=>updateExercise(activeDayIdx,exIdx,{name:e.target.value})}/></label>
              <label>Type<select value={ex.type} onChange={e=>updateExercise(activeDayIdx,exIdx,{type:e.target.value as ExerciseType})}><option value="strength">Strength</option><option value="cardio">Cardio</option><option value="mobility">Mobility</option><option value="recovery">Recovery</option></select></label>
              <label>Muscle group<input placeholder="e.g. Legs" value={ex.muscle_group} onChange={e=>updateExercise(activeDayIdx,exIdx,{muscle_group:e.target.value})}/></label>
              <label>Sets<input placeholder="3" value={ex.sets||''} onChange={e=>updateExercise(activeDayIdx,exIdx,{sets:e.target.value})}/></label>
              <label>Reps / Time<input placeholder="10" value={ex.reps||''} onChange={e=>updateExercise(activeDayIdx,exIdx,{reps:e.target.value})}/></label>
              <label>Rest (s)<input type="number" placeholder="60" value={ex.rest_seconds??60} onChange={e=>updateExercise(activeDayIdx,exIdx,{rest_seconds:Number(e.target.value)})}/></label>
              <button type="button" className="danger" onClick={()=>removeExercise(activeDayIdx,exIdx)}>Remove</button>
            </div>)}
            {pSchedule[activeDayIdx].exercises.length===0&&<label htmlFor="wk-quick-ex">{pSchedule[activeDayIdx].day} · exercise</label>}
            {pSchedule[activeDayIdx].exercises.length===0&&<input id="wk-quick-ex" placeholder="Add first exercise (e.g. Goblet Squat)" onChange={e=>{if(e.target.value)setPSchedule(prev=>prev.map((d,i)=>i===activeDayIdx?{...d,rest_day:false,exercises:[{name:e.target.value,muscle_group:'General',order:1,type:'strength',sets:'3',reps:'10',rest_seconds:60}]}:d))}}/>}
            <button type="button" onClick={()=>addExercise(activeDayIdx)}><Plus size={14}/>Add exercise</button>
            <label>Cool-down instructions<input value={pSchedule[activeDayIdx].cooldown} onChange={e=>updateDayField(activeDayIdx,'cooldown',e.target.value)}/></label>
          </>}
        </div>}
        {planErr&&<p role="alert" className="error">{planErr}</p>}
        <button className="primary" onClick={()=>{if(!selectedMemberId){setPlanErr('Please select a member before saving.');return}if(!pTitle.trim()){setPlanErr('Plan title is required.');return}setPlanErr('');run(async()=>{await act(gym.id,'wk_plan_save',{id:editingPlan?.id,member:selectedMemberId,title:pTitle,goal:pGoal,experience_level:pLevel,start_date:pStart,end_date:pEnd||null,weekly_days:pDaysCount,status:'active',content:pSchedule});setModal('');await load()},'Workout plan saved')}}>Save</button>
      </div>}
    </Modal>}

    {modal==='template'&&<Modal title={editingTpl?'Edit template':'New workout template'} close={()=>setModal('')}>
      <Fields label="Save template" fields={[{name:'name',label:'Template name',value:editingTpl?.name},{name:'goal',label:'Fitness goal',options:[['general_fitness','General fitness'],['strength','Strength'],['muscle_gain','Muscle gain'],['mobility','Mobility'],['endurance','Endurance']]},{name:'experience_level',label:'Experience level',options:[['beginner','Beginner'],['intermediate','Intermediate'],['advanced','Advanced']]},{name:'weekly_days',label:'Weekly days',type:'number',min:1,max:7,value:'3'},{name:'focus',label:'Monday focus',value:'Full-Body Session'},{name:'exercise',label:'Starter exercise',value:'Goblet Squat'}]} submit={v=>run(async()=>{const sched=normalizeDays([{day:'Monday',focus:v.focus,exercise:v.exercise}]);await act(gym.id,'wk_template_save',{id:editingTpl?.id,name:v.name,goal:v.goal,experience_level:v.experience_level,weekly_days:Number(v.weekly_days),schedule:sched});setModal('');await load()},'Template saved')}/>
    </Modal>}

    {modal==='diet'&&<Modal title="Structured nutrition plan" close={()=>{setModal('');setDietFile(null)}}>
      {!members.length?<Empty>No assigned members available.</Empty>:<div className="fields">
        <label htmlFor="diet-member">Member</label>
        <select id="diet-member" value={dietMemberId||members[0]?.id||''} onChange={e=>setDietMemberId(e.target.value)}>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_code}</option>)}</select>
        <label htmlFor="diet-title">Plan title</label>
        <input id="diet-title" value={dietTitle} onChange={e=>setDietTitle(e.target.value)} placeholder="e.g. Lean Strength Nutrition"/>
        <label>Private PDF attachment (optional)<input type="file" accept="application/pdf" onChange={e=>setDietFile(e.target.files?.[0]||null)}/></label>
        <div className="wk-strip" role="tablist" aria-label="Edit nutrition day">
          {DAYS_OF_WEEK.map(d=>{const has=Object.values(dietDraft[d]||{}).some(Boolean);return <button type="button" key={d} role="tab" aria-selected={dietFormDay===d} className={(dietFormDay===d?'selected':'')+(has?' has-data':'')} onClick={()=>setDietFormDay(d)}><span>{d.slice(0,3)}</span><i className="wk-dot" aria-hidden="true"/></button>})}
        </div>
        {([['breakfast','Breakfast'],['morning_snack','Morning snack (optional)'],['lunch','Lunch'],['evening_snack','Evening snack (optional)'],['dinner','Dinner'],['instructions','Notes (optional)']] as const).map(([k,lbl])=><label key={dietFormDay+'-'+k}>{dietFormDay} · {lbl}<textarea rows={2} value={dietDraft[dietFormDay]?.[k]||''} onChange={e=>setDietDraft(prev=>({...prev,[dietFormDay]:{...(prev[dietFormDay]||{}),[k]:e.target.value}}))}/></label>)}
        <button className="primary" onClick={()=>run(async()=>{const targetMember=dietMemberId||members[0].id;let attachment:string|undefined;if(dietFile){const path=gym.id+'/'+targetMember+'/'+crypto.randomUUID()+'.pdf';const up=await browser().storage.from('gym-private').upload(path,dietFile,{contentType:'application/pdf'});if(up.error)throw up.error;attachment=path}const content=DAYS_OF_WEEK.map(day=>({day,...(dietDraft[day]||{})})).filter(entry=>Object.entries(entry).some(([k,v])=>k!=='day'&&String(v||'').trim()));await act(gym.id,'diet',{member:targetMember,title:dietTitle||'Nutrition Plan',attachment,content});setModal('');setDietFile(null);setDietDraft({});setDietTitle('');await load()},'Nutrition plan saved')}>Save nutrition plan</button>
      </div>}
    </Modal>}

    {modal==='reassign'&&<Modal title="Reassign trainer" close={()=>setModal('')}>
      <Fields label="Reassign" fields={[{name:'member',label:'Member',options:members.map(m=>[m.id,m.full_name])},{name:'trainer',label:'New trainer',options:[['','Unassigned'] as [string,string],...trainers.map(t=>[t.user_id,t.full_name] as [string,string])]}]} submit={v=>run(async()=>{await act(gym.id,'wk_plan_reassign',{member:v.member,trainer:v.trainer||null});setModal('');await load()},'Trainer reassigned')}/>
    </Modal>}

    {modal==='feedback'&&feedbackLog&&<Modal title="Trainer feedback" close={()=>{setModal('');setFeedbackLog(null)}}>
      <Fields label="Save feedback" fields={[{name:'feedback',label:'Feedback for '+memberName(feedbackLog.member_id),type:'textarea',value:feedbackLog.trainer_feedback}]} submit={v=>run(async()=>{await act(gym.id,'wk_log_feedback',{id:feedbackLog.id,member:feedbackLog.member_id,feedback:v.feedback});setModal('');setFeedbackLog(null);await load()},'Feedback saved')}/>
    </Modal>}
  </>
}

