import './style.css'
import type {Metadata,Viewport} from 'next'
import {Inter,Plus_Jakarta_Sans,Manrope} from 'next/font/google'
const inter=Inter({subsets:['latin'],weight:['400','500','600','700'],variable:'--font-inter',display:'swap'})
const jakarta=Plus_Jakarta_Sans({subsets:['latin'],weight:['500','600','700'],variable:'--font-jakarta',display:'swap'})
const manrope=Manrope({subsets:['latin'],weight:['500','600','700'],variable:'--font-manrope',display:'swap'})
export const dynamic='force-dynamic'
export const metadata:Metadata={title:{default:'Hinopt GymOrbit',template:'%s | Hinopt GymOrbit'},description:'Enterprise gym membership, attendance, billing, and renewal management by Hinopt',manifest:'/manifest.webmanifest',appleWebApp:{capable:true,title:'GymOrbit'},icons:{icon:'/icon-192.png',apple:'/icon-192.png'}}
export const viewport:Viewport={themeColor:'#102C25',width:'device-width',initialScale:1,viewportFit:'cover'}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en" className={`${inter.variable} ${jakarta.variable} ${manrope.variable}`}><body>{children}</body></html>}
