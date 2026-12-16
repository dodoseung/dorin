import { env } from 'cloudflare:workers'
import initial from './initial.json'

export const dynamic='force-dynamic'
const pagesOrigin='https://dodoseung.github.io'
const journalOrigin='https://our21-journal.tastycalf2048.chatgpt.site'
const headers={'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}

function reply(request:Request,status:number,body:unknown=null) {
  const h=new Headers(headers)
  h.set('Vary','Origin')
  if(request.headers.get('Origin')===pagesOrigin) h.set('Access-Control-Allow-Origin',pagesOrigin)
  return Response.json(body,{status,headers:h})
}

// Preflight checks browser origin and request shape only. GET and PUT always
// verify the journal proof, including requests from our GitHub Pages origin.
export async function OPTIONS(request:Request) {
  const h=new Headers(headers)
  h.set('Vary','Origin, Access-Control-Request-Method, Access-Control-Request-Headers')
  const method=request.headers.get('Access-Control-Request-Method')
  const names=(request.headers.get('Access-Control-Request-Headers')||'')
    .split(',').map(name=>name.trim().toLowerCase()).filter(Boolean)
  if(request.headers.get('Origin')!==pagesOrigin || (method!=='GET' && method!=='PUT') ||
     names.some(name=>name!=='content-type' && name!=='x-journal')){
    return new Response(null,{status:403,headers:h})
  }
  h.set('Access-Control-Allow-Origin',pagesOrigin)
  h.set('Access-Control-Allow-Methods','GET, PUT')
  h.set('Access-Control-Allow-Headers','Content-Type, X-Journal')
  h.set('Access-Control-Max-Age','600')
  return new Response(null,{status:204,headers:h})
}

async function permitted(request:Request) {
  const origin=request.headers.get('Origin')
  // Keep the original public hostname valid if the host rewrites the Worker URL.
  if(origin!==null && origin!==pagesOrigin && origin!==journalOrigin && origin!==new URL(request.url).origin) return false
  const pass=request.headers.get('x-journal') || ''
  if (!/^[a-f0-9]{64}$/.test(pass)) return false
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pass))
  const actual=Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('')
  let diff=0
  for(let i=0;i<actual.length;i++) diff|=actual.charCodeAt(i)^initial.check.charCodeAt(i)
  return diff===0
}
export async function GET(request:Request){
  if(!await permitted(request)) return reply(request,403)
  if(!env.DB) return reply(request,503)
  const book=await env.DB.prepare('SELECT revision, payload FROM book WHERE id=1').first()
  return reply(request,200,book || {revision:0,payload:initial.payload})
}
export async function PUT(request:Request){
  if(!await permitted(request)) return reply(request,403)
  if(!env.DB) return reply(request,503)
  if(Number(request.headers.get('Content-Length'))>1500100) return reply(request,413)
  const input=await request.json().catch(()=>null) as {revision?:number,payload?:string}|null
  const revision=input?.revision, payload=input?.payload
  if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0||
     typeof payload!=='string'||payload.length>1500000||payload.length<64||
     !/^[a-zA-Z0-9+/]+={0,2}$/.test(payload)) return reply(request,400)
  // Compare-and-swap makes concurrent saves explicit, including the very first one.
  const result=revision===0?
    await env.DB.prepare('INSERT OR IGNORE INTO book (id,revision,payload) VALUES(1,1,?)').bind(payload).run():
    await env.DB.prepare('UPDATE book SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(payload,revision).run()
  return result.meta.changes===1 ? reply(request,200,{revision:revision+1}) : reply(request,409)
}
