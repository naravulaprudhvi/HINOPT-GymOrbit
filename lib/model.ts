export interface Gym{id:string;name:string;phone:string;address:string;upi_id:string|null;brand_color:string;timezone:string;active:boolean;staff_checkin_only:boolean;whatsapp_enabled:boolean;logo_url:string|null;is_demo?:boolean}
export interface Member{id:string;member_code:string;full_name:string;phone:string;join_date:string;membership_status:string;days_remaining:number|null;end_date:string|null;start_date:string|null;plan_name:string|null;plan_id:string|null;photo_url:string|null;trainer_id:string|null;emergency_contact:string|null;user_id:string|null;active:boolean}
export interface Plan{id:string;name:string;price:number;duration_days:number;description:string;active:boolean}
export interface Summary{total:number;active:number;expired:number;expiring:number;frozen:number;pending:number;today:number;revenue:number;forecast:number;week:{day:string;count:number}[]}
export type Role='admin'|'owner'|'staff'|'trainer'|'member'
export type Navigate=(view:string,member?:string)=>void
export interface Context{gym:Gym;role:Role;view:string;focus:string;go:Navigate;refresh:()=>void;run:(work:()=>Promise<unknown>,message?:string)=>Promise<void>;revision:number}
export interface Field{name:string;label:string;type?:string;options?:[string,string][];value?:string;optional?:boolean;min?:number;max?:number}

