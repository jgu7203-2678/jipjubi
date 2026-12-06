const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'GET') return Response.json({ error: 'GET 요청만 지원합니다.' }, { status: 405, headers: cors });
  if (!env.DATA_GO_KR_SERVICE_KEY) return Response.json({ error: '공공데이터포털 인증키가 설정되지 않았습니다.' }, { status: 503, headers: cors });

  try {
    const url = new URL('https://apis.data.go.kr/1741000/StanReginCd/getStanReginCdList');
    url.search = new URLSearchParams({
      ServiceKey: env.DATA_GO_KR_SERVICE_KEY,
      pageNo: '1',
      numOfRows: '1000',
      type: 'json'
    }).toString();
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); }
    catch { throw new Error('법정동 지역목록 응답을 해석하지 못했습니다.'); }
    const blocks = data?.StanReginCd || [];
    const head = blocks.flatMap(x => x.head || []);
    const rows = blocks.flatMap(x => x.row || []);
    const resultCode = head.find(x => x.RESULT)?.RESULT?.CODE || head.find(x => x.resultCode)?.resultCode;
    if (!response.ok || (resultCode && !['INFO-0', '00'].includes(resultCode))) {
      const message = head.find(x => x.RESULT)?.RESULT?.MESSAGE || '행정안전부 법정동 코드 API 이용 권한을 확인해주세요.';
      return Response.json({ error: message, resultCode }, { status: 502, headers: cors });
    }
    const regions = rows.map(row => ({
      code: String(row.region_cd || ''),
      parent: String(row.locathigh_cd || ''),
      name: String(row.locatadd_nm || ''),
      sido: String(row.sido_cd || ''),
      sgg: String(row.sgg_cd || ''),
      umd: String(row.umd_cd || '')
    })).filter(row => /^\\d{10}$/.test(row.code) && row.name);
    if (!regions.length) return Response.json({ error: '지역코드 목록이 비어 있습니다. API 응답 형식을 확인해주세요.' }, { status: 502, headers: cors });
    return Response.json({ ok: true, regions }, { headers: { ...cors, 'Cache-Control': 'public, max-age=86400' } });
  } catch (error) {
    return Response.json({ error: error?.message || '지역 목록을 불러오지 못했습니다.' }, { status: 502, headers: cors });
  }
}
