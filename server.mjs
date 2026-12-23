import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
process.umask(0o077)
const db=new DatabaseSync('customers.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, salt TEXT, hash BLOB)')
const lookup=db.prepare('SELECT * FROM customers WHERE name=?')
const sessions=new Map(), attempts=new Map()
const origin='http://127.0.0.1:8147'
const token=()=>randomBytes(32).toString('hex')
const file=name=>readFileSync('public/'+name,'utf8')
const page=html=>file('login.html').replace('<!--content-->',()=>html)
const form=(create,error='')=>{
 const title=create?'Create account':'Log in'
 return page(`<small>Kappi House</small><h1>${title}</h1>
 <form method="post" action="/${create?'register':'login'}">
 <label>Username<input name="username" autocomplete="username" required pattern="[a-zA-Z0-9_.\\-]{3,32}" title="3–32 letters, numbers, dots, underscores or hyphens"></label>
 <label>Password<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${create?'new':'current'}-password"></label>
 ${create?'<small style="text-transform:none;letter-spacing:0">Use at least 8 characters.</small>':''}
 <div role="alert">${error}</div><button class="btn">${title}</button></form>
 <a class="secondary" href="/${create?'login':'register'}">${create?'Log in':'Create account'}</a><a class="secondary" href="/#menu">Menu</a>`)
}
let busy=false
async function serve(req,res){
 const path=new URL(req.url,origin).pathname
 const send=(body,status=200,type='text/html; charset=utf-8')=>{
  res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'})
  res.end(body)
 }
 if(req.headers.host!==new URL(origin).host)return send('Invalid host',403)
 const sid=req.headers.cookie?.match(/(?:^|; *)kappi=([a-f0-9]+)/)?.[1]
 const session=sessions.get(sid)
 const user=session?.expires>Date.now()?session:null
 const redirect=(value,to)=>{
  sessions.delete(sid)
  res.writeHead(303,{Location:to,'Set-Cookie':'kappi='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(value?28800:0)})
  res.end()
 }
 if(req.method==='POST'){
  if(req.headers.origin!==origin)return send('Invalid request',403)
  if(path==='/logout')return redirect('','/')
  const create=path==='/register'
  if(!create && path!=='/login')return send('Not found',404)
  let body=''
  req.setEncoding('utf8')
  for await (const chunk of req){body+=chunk;if(body.length>4096)return send('Too large',413)}
  const fields=new URLSearchParams(body),name=fields.get('username')||'',password=fields.get('password')||''
  if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(name)||password.length<8||password.length>128)return send(form(create,'Use a 3–32 character username and an 8–128 character password.'),400)
  const now=Date.now(),ip=req.socket.remoteAddress
  const recent=(attempts.get(ip)||[]).filter(t=>now-t<60000)
  if(busy||recent.length>=15)return send(form(create,'Please try again in a minute.'),429)
  attempts.set(ip,[...recent,now])
  const record=lookup.get(name),salt=record?.salt||token()
  let hash
  busy=true
  try {hash=await promisify(scrypt)(password,salt,64,{N:131072,r:8,p:1,maxmem:256*1024*1024})} finally {busy=false}
  if(create){
   if(record)return send(form(true,'Choose a different username.'),409)
   db.prepare('INSERT INTO customers(name,salt,hash) VALUES(?,?,?)').run(name,salt,hash)
  }else if(!record||!timingSafeEqual(hash,record.hash))return send(form(false,'Incorrect username or password.'),401)
  const {id,name:username}=lookup.get(name),key=token()
  sessions.set(key,{id,username,expires:Date.now()+28800000})
  return redirect(key,'/#menu')
 }
 if(path==='/')return send(file('index.html').replace('<!--account-->',user?user.username:'Log in').replace('data-cart=""','data-cart="'+(user?.id||'')+'"'))
 if(['/login','/account','/register'].includes(path))return send(user?page(`<small>My account</small><h1>Welcome, ${user.username}</h1><a class="btn" href="/#menu">Browse menu</a><form method="post" action="/logout"><button class="secondary">Sign out</button></form>`):form(path==='/register'))
 const types={'/cart.css':'text/css','/cart.js':'text/javascript','/menu.jpg':'image/jpeg','/cafe.jpg':'image/jpeg'}
 if(Object.hasOwn(types,path))return send(readFileSync('public'+path),200,types[path])
 send('Not found',404)
}
http.createServer((req,res)=>serve(req,res).catch(()=>{res.writeHead(500);res.end('Please try again')})).listen(8147,'127.0.0.1',()=>console.log(origin+'/login'))
