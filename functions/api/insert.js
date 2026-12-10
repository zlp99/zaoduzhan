// 早读站 · 内容写入接口（供自动化任务调用）
// POST /api/insert  +  请求头 x-auth-key: <WRITE_KEY>
// body(JSON): { date, type('zaobao'|'shenlun'), issue, summary, tags, body_html }
// 密钥存于 Cloudflare Pages 环境变量 WRITE_KEY（不在代码仓库中）
const UPSTREAM = 'https://zaoduzhan.app.workbuddy.host/.cloud/database/rest/daily_entries';
const WB_KEY = 'wbpk_s1F11WuqFDAWT6PrVEvZ1n_U7ojYvy2fcUZVJYMp6eBbMn9Ww7sIVP2';

const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8' }
});

export async function onRequestPost({ request, env }) {
  // 1. 密钥校验（常量时间比较，防时序侧信道）
  const key = request.headers.get('x-auth-key') || '';
  const secret = env.WRITE_KEY || '';
  let diff = key.length ^ secret.length;
  for (let i = 0; i < key.length && i < secret.length; i++) {
    diff |= key.charCodeAt(i) ^ secret.charCodeAt(i);
  }
  if (!secret || diff !== 0) {
    return json(401, { error: 'unauthorized' });
  }

  // 2. 解析与基本校验
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'bad_json' }); }
  const { date, type, summary, tags, body_html } = body || {};
  let { issue } = body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return json(400, { error: 'bad_date' });
  if (!['zaobao', 'shenlun'].includes(type)) return json(400, { error: 'bad_type' });
  if (typeof body_html !== 'string' || !body_html || body_html.length > 200000) return json(400, { error: 'bad_body' });

  // 2.5 期数未传时自动计算：该板块当前最大期数 + 1
  if (issue === undefined || issue === null || issue === '') {
    try {
      const r = await fetch(`${UPSTREAM}?select=issue&type=eq.${type}&order=issue.desc&limit=1`, {
        headers: { 'x-wb-webapp-access-key': WB_KEY }
      });
      if (r.ok) {
        const rows = await r.json();
        issue = Array.isArray(rows) && rows.length ? Number(rows[0].issue) + 1 : 1;
      }
    } catch { /* 查询失败则仍要求显式传入 */ }
  }
  issue = Number(issue);
  if (!Number.isInteger(issue) || issue < 1 || issue > 9999) return json(400, { error: 'bad_issue' });

  // 3. 当天去重（同板块同日期已存在则直接返回，不覆盖）
  try {
    const chk = await fetch(`${UPSTREAM}?select=id&type=eq.${type}&date=eq.${date}`, {
      headers: { 'x-wb-webapp-access-key': WB_KEY }
    });
    if (chk.ok) {
      const rows = await chk.json();
      if (Array.isArray(rows) && rows.length > 0) {
        return json(200, { ok: true, duplicate: true, msg: '当天该板块内容已存在，未重复插入' });
      }
    }
  } catch { /* 去重检查失败不阻断，数据库层 UNIQUE 兜底 */ }

  // 4. 写入上游数据库
  try {
    const res = await fetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'x-wb-webapp-access-key': WB_KEY,
        'Content-Type': 'application/json',
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({ date, type, issue, summary: summary || '', tags: tags || '', body_html })
    });
    if (!res.ok) {
      const t = await res.text();
      return json(502, { error: 'upstream_' + res.status, detail: t.slice(0, 300) });
    }
    const row = await res.json();
    return json(200, { ok: true, duplicate: false, id: Array.isArray(row) ? row[0]?.id : null });
  } catch (e) {
    return json(502, { error: 'proxy_failed' });
  }
}

export async function onRequest() {
  return json(405, { error: 'use_post' });
}
