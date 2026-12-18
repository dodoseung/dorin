// The original host redirects browser visits to Pages. Do not forward a
// journal proof or write to a second database from a pre-migration tab.
export const dynamic = 'force-dynamic'
const pages = 'https://dodoseung.github.io'
const destination = pages + '/dorin/'

function headersFor(request: Request) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'Vary': 'Origin',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff'
  })
  if (request.headers.get('Origin') === pages) headers.set('Access-Control-Allow-Origin', pages)
  return headers
}

export async function OPTIONS(request: Request) {
  const headers = headersFor(request)
  if (!headers.has('Access-Control-Allow-Origin')) return new Response(null, {status:403,headers})
  headers.set('Access-Control-Allow-Methods','GET, PUT')
  headers.set('Access-Control-Allow-Headers','Content-Type, X-Journal')
  return new Response(null, {status:204,headers})
}

function moved(request: Request) {
  return Response.json({message:'기존 기록장이 dorin으로 이전했습니다. 새로고침해 주세요.',url:destination},
    {status:410,headers:headersFor(request)})
}
export async function GET(request: Request) { return moved(request) }
export async function PUT(request: Request) { return moved(request) }
