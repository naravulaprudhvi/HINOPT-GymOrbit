import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
const packages={devanagari:'noto-sans-devanagari',telugu:'noto-sans-telugu',greek:'noto-sans',cyrillic:'noto-sans','latin-ext':'noto-sans'}
mkdirSync('lib/generated',{recursive:true})
const fonts={}
for(const [script,family] of Object.entries(packages)){
 const dir='node_modules/@fontsource/'+family
 fonts[script]=readFileSync(dir+'/files/'+family+'-'+script+'-400-normal.woff').toString('base64')
 copyFileSync(dir+'/LICENSE','lib/generated/'+family+'-LICENSE.txt')
}
writeFileSync('lib/generated/receipt-fonts.json',JSON.stringify(fonts))

