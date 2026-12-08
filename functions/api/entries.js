// 早读站 · 同源代理：浏览器 → /api/entries → WorkBuddy 云数据库（服务器对服务器，无 Origin 限制）
// publishableKey 为公开标识（无独立权限，服务端按 Origin 白名单+此 key 识别应用）
const UPSTREAM = 'https://zaoduzhan.app.workbuddy.host/.cloud/database/rest/daily_entries?select=date,type,issue,summary,tags,body_html&order=date.desc,issue.desc&limit=500';
const WB_KEY = 'wbpk_s1F11WuqFDAWT6PrVEvZ1n_U7ojYvy2fcUZVJYMp6eBbMn9Ww7sIVP2';

export async function onRequest() {
  try {
    const res = await fetch(UPSTREAM, {
      headers: { 'x-wb-webapp-access-key': WB_KEY },
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    if (!res.ok) {
      return new Response(JSON.stringify({ error: 'upstream_' + res.status }), {
        status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
    return new Response(res.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300'
      }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'proxy_failed' }), {
      status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}
