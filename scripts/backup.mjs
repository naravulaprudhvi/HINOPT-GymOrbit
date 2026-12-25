// Encrypted backup helper for Hinopt GymOrbit.
// Usage:
//   BACKUP_PASSPHRASE="..." node scripts/backup.mjs encrypt <input-file> [out-dir]
//   BACKUP_PASSPHRASE="..." node scripts/backup.mjs decrypt <input.enc> <output-file>
//   BACKUP_PASSPHRASE="..." node scripts/backup.mjs verify <input.enc>
// Never prints passphrases or writes unencrypted artifacts to git-tracked folders.
import {createCipheriv,createDecipheriv,createHash,randomBytes,scryptSync} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'

const [,,cmd,src,dst]=process.argv
const pass=process.env.BACKUP_PASSPHRASE
if(!cmd||!src||!['encrypt','decrypt','verify'].includes(cmd)){
 console.error('Usage: BACKUP_PASSPHRASE=... node scripts/backup.mjs <encrypt|decrypt|verify> <src> [dst]')
 process.exit(1)
}
if(!pass||pass.length<16){
 console.error('BACKUP_PASSPHRASE must be at least 16 characters.')
 process.exit(1)
}

const MAGIC=Buffer.from('GYMORB01')
if(cmd==='encrypt'){
 const outDir=resolve(dst||'.local/backups')
 mkdirSync(outDir,{recursive:true})
 const plain=readFileSync(resolve(src))
 const salt=randomBytes(16),iv=randomBytes(12)
 const key=scryptSync(pass,salt,32)
 const cipher=createCipheriv('aes-256-gcm',key,iv)
 const enc=Buffer.concat([cipher.update(plain),cipher.final()])
 const tag=cipher.getAuthTag()
 const bundle=Buffer.concat([MAGIC,salt,iv,tag,enc])
 const name=basename(src)+'.enc'
 const outPath=join(outDir,name)
 writeFileSync(outPath,bundle,{mode:0o600})
 const hash=createHash('sha256').update(bundle).digest('hex')
 writeFileSync(outPath+'.sha256',hash+'  '+name+'\n',{mode:0o600})
 console.log('Encrypted backup written to '+outPath+' (sha256: '+hash.slice(0,12)+'...)')
}else{
 const bundle=readFileSync(resolve(src))
 if(bundle.length<52||!bundle.subarray(0,8).equals(MAGIC)){
  console.error('Invalid backup header.')
  process.exit(1)
 }
 const salt=bundle.subarray(8,24),iv=bundle.subarray(24,36),tag=bundle.subarray(36,52),enc=bundle.subarray(52)
 const key=scryptSync(pass,salt,32)
 const decipher=createDecipheriv('aes-256-gcm',key,iv)
 decipher.setAuthTag(tag)
 const plain=Buffer.concat([decipher.update(enc),decipher.final()])
 if(cmd==='verify'){
  console.log('Backup integrity verified ('+plain.length+' bytes plaintext).')
 }else{
  if(!dst){console.error('Output file path required for decrypt.');process.exit(1)}
  writeFileSync(resolve(dst),plain,{mode:0o600})
  console.log('Decrypted backup written to '+resolve(dst)+' ('+plain.length+' bytes).')
 }
}
