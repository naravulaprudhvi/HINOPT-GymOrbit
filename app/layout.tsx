import './style.css'
import type {Metadata,Viewport} from 'next'
export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Hinopt GymOrbit',description:'Gym membership and renewal management',manifest:'/manifest.webmanifest',appleWebApp:{capable:true,title:'GymOrbit'},icons:{icon:'/icon-192.png',apple:'/icon-192.png'}}
export const viewport:Viewport={themeColor:'#12332a',width:'device-width',initialScale:1,viewportFit:'cover'}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
