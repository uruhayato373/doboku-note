import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('記事別広告は同じ案件でもASPを分け、旧ラベルの行も含め、未観測や一部取得を0にしない', () => {
  const script = `
    import { performanceByPath } from './tools/admin-app/src/lib/affiliate-performance.ts';
    import { selectPages } from './tools/admin-app/src/lib/select-affiliate-pages.ts';
    const event = { page:'/exam/a/?s=1#x', label:'A', placement:'rail', eventName:'affiliate_cta_impression', eventCount:9 };
    const rows = [event,{ ...event, destination:'a8', productId:'mat', eventCount:1 },
      { ...event, destination:'moshimo', productId:'3', eventName:'affiliate_cta_click', eventCount:2 },
      { ...event, page:'/exam/b', eventCount:15 }];
    const period = { startDate:'2026-12-01', endDate:'2026-12-14' };
    const order = {site:'main', program:'job', page:'/exam/a/', clickedAt:'2026-11-30T15:00:00Z', status:'確定', revenueYen:100};
    const orders = [order, {...order,status:'キャンセル'}, {...order,status:'未確定'}, {...order,page:null},
      {...order,site:'note'}, {...order,program:'other'}, {...order,clickedAt:'2026-12-14T15:00:00Z'}];
    const aggregate = (hits,p) => performanceByPath(hits,p,orders,'main',new Set(['job']));
    const data = aggregate(rows,period);
    const pending = performanceByPath(rows,period,[{...order,page:'/土木',status:'未確定'}],'main',new Set(['job']));
    if (pending.forPage('/%E5%9C%9F%E6%9C%A8').sale.yen !== null) throw Error('未確定を0円と表示');
    const withA8 = aggregate([...rows, {...event, eventName:'affiliate_cta_click', eventCount:3, destination:'a8'}],period);
    if (withA8.forPage('/exam/a').a8Clicks !== 3) throw Error('A8以外のクリックが混ざった');
    if (data.forPage('/exam/c', true).impressions !== 0) throw Error('訪問あり・表示なし');
    if (aggregate(rows,{...period,limited:true}).forPage('/exam/c',true).impressions !== null) throw Error('欠測');
    const all = ['b','c','a'].map(s => ({...data.forPage('/exam/'+s),sessions:1,title:'JOB '+s,path:'/exam/'+s,category:'one',career:s!=='b'}));
    const opts = {category:'',q:'',filter:'',sort:'impressions'};
    const pick = (changes) => selectPages(all,{...opts,...changes}).map(p=>p.path.slice(-1)).join('');
    console.log(JSON.stringify({ all, unknown:data.unknown, partial:aggregate(rows,{...period,truncated:true}).forPage('/exam/b'),
      missing:aggregate(undefined,undefined).forPage('/exam/a'), sorts:[pick({}),pick({filter:'clicked'}),pick({filter:'no-click'}),
      pick({filter:'career',sort:'ctr'}),pick({filter:'converted'}),pick({q:'job b'}),pick({category:'two'}),pick({sort:'ctr'})] }));
  `;
  const d = JSON.parse(execFileSync(process.execPath,['--conditions=react-server','--import','tsx','--input-type=module','-e',script],{encoding:'utf8'}));
  const [b,c,a] = d.all;
  assert.equal(a.a8Clicks, null);
  assert.deepEqual([a.impressions,a.clicks,a.ctr,a.slots.length],[10,2,0.2,3]);
  assert.deepEqual(a.sale,{count:3,approved:1,cancelled:1,yen:100});
  assert.equal(d.unknown.count,1);
  assert.deepEqual([b.clicks,b.ctr,b.conversions],[0,0,null]);
  assert.deepEqual([c.impressions,c.clicks,c.conversions],[null,null,null]);
  assert.deepEqual([d.partial.clicks,d.partial.ctr,d.missing.impressions,d.missing.conversions],[null,null,null,null]);
  assert.deepEqual(d.sorts,['bac','a','b','ac','a','b','','abc']);
});

test('転職・年収の重点記事が、管理画面のキャリア絞り込みから欠落しない', async () => {
  await import('tsx');
  const { HIGH_INTENT_CAREER_SLUGS } = await import('../src/config/affiliate-creatives.ts');
  const { getPublicDocPath } = await import('../src/lib/content-routes.ts');
  const { getPerformance } = await import('../tools/admin-app/src/lib/affiliate-performance.ts');
  const { selectPages } = await import('../tools/admin-app/src/lib/select-affiliate-pages.ts');
  const rows = selectPages(getPerformance().pages, { filter:'career', sort:'clicks', category:'', q:'' });
  const paths = new Set(rows.map(row => row.path));
  assert.ok(HIGH_INTENT_CAREER_SLUGS.size > 0);
  for (const slug of HIGH_INTENT_CAREER_SLUGS) assert.ok(paths.has(getPublicDocPath(slug)), slug);
});
