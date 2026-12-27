import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import goalsData from '@/config/study-goals.json';
import nextData from '@/config/primary-next.json';
import samplesData from '../../config/material-samples.json';
import productsData from '../../config/products.json';
import { getAllCategories } from './categories';
import { findDocByPublicPath, getPublicDocPath, getPublicDocRouteArea } from './content-routes';
import { getCategoryArea } from './content-taxonomy';
import type { DocMeta } from './docs';
import { lawSeriesGroup } from './law-wiring';
import { materialIdentity } from './material-identity';
import { materialSample, sampleHash } from './material-samples';
import { noteCtaImage } from './note-cta-images';
import { getMagazine, type MagazineId } from './note-magazines';
import { PRACTICE_SAMPLES } from './practice-samples';
import { resolvePrimaryNext } from './primary-next';
import { isResumable } from './resume/index-data';
import { getCardImage } from './site-thumbnail';
import { extractHeadings } from './toc';

/** ok=条件を満たす / na=対象外（理由あり）/ ng=直す */
type AuditState = 'ok' | 'na' | 'ng';
export interface AuditRow { readonly unit: string; readonly id: string; readonly state: AuditState; readonly detail: string }

const STAGES = ['first', 'past', 'written', 'review'] as const;
type Goal = { label: string; note: string; href: string };
type Product = { id: string; channel: string; catalog: { status?: string } };

export interface AuditInput {
  readonly docs: readonly DocMeta[];
  /** 記事の本文（見出しと無料の練習の実在を確かめる） */
  readonly body: (slug: string) => string | null;
  readonly goals?: Record<string, Record<string, Goal>>;
  readonly goalsNa?: Record<string, Record<string, string>>;
  readonly products?: readonly Product[];
  readonly sampleOf?: typeof materialSample;
}

const isExternalOrTool = (href: string) => /^\/(tools|search|topics|laws|standards|links)(\/|$)/u.test(href);

/** 資格×段階の全組に、入口か「無い理由」がある */
function auditGoals(input: AuditInput): AuditRow[] {
  const goals = input.goals ?? (goalsData.goals as unknown as Record<string, Record<string, Goal>>);
  const na = input.goalsNa ?? (goalsData.na as Record<string, Record<string, string>>);
  const exams = getAllCategories().filter((c) => getCategoryArea(c.slug) === 'exam').map((c) => c.slug);
  const rows: AuditRow[] = [];
  for (const slug of exams) for (const stage of STAGES) {
    const id = `${slug}:${stage}`;
    const goal = goals[slug]?.[stage];
    const reason = na[slug]?.[stage];
    if (goal && reason) rows.push({ unit: 'goal', id, state: 'ng', detail: '入口と「無い理由」の両方がある' });
    else if (!goal) rows.push({ unit: 'goal', id, state: reason ? 'na' : 'ng', detail: reason ?? '入口も「無い理由」も無い' });
    else {
      const path = goal.href.split('#')[0]!;
      const doc = path && !isExternalOrTool(path) ? findDocByPublicPath(path) : null;
      const hub = path.match(/^\/exam\/([^/]+)\/?$/u);
      const known = !path || isExternalOrTool(path) || (hub !== null && exams.includes(hub[1]!)) || (doc !== null && input.docs.some((d) => d.slug === doc.slug && d.published !== false));
      rows.push({ unit: 'goal', id, state: known ? 'ok' : 'ng', detail: known ? goal.href : `行き先が無い: ${goal.href}` });
    }
  }
  for (const slug of Object.keys(goals)) if (!exams.includes(slug)) rows.push({ unit: 'goal', id: slug, state: 'ng', detail: '資格の一覧に無い' });
  return rows;
}

/** 公開記事の全件に、次の 1 件（または出さない理由）と一覧の画像がある。別の資格の次へ送らない */
function auditDocs(input: AuditInput): AuditRow[] {
  const published = input.docs.filter((d) => d.published !== false);
  const bySlug = new Map(published.map((d) => [d.slug, d]));
  const byCategory = Map.groupBy(published, (d) => d.category);
  const lawGroup = lawSeriesGroup(byCategory.get('laws') ?? []);
  const rows: AuditRow[] = [];
  const paths = new Map<string, string>();
  const ids = new Map<string, Set<string>>();
  const headingIds = (slug: string) => {
    if (!ids.has(slug)) ids.set(slug, new Set(extractHeadings(input.body(slug) ?? '', 2, 6).map((h) => h.id)));
    return ids.get(slug)!;
  };
  for (const doc of published) {
    if (getPublicDocRouteArea(doc.slug)) {
      const path = getPublicDocPath(doc.slug);
      const other = paths.get(path);
      if (other) rows.push({ unit: 'url', id: doc.slug, state: 'ng', detail: `URL が ${other} と同じ` });
      else { paths.set(path, doc.slug); rows.push({ unit: 'url', id: doc.slug, state: 'ok', detail: path }); }
    } else rows.push({ unit: 'url', id: doc.slug, state: 'ng', detail: '公開 URL が決まらない' });

    const result = resolvePrimaryNext(doc, byCategory.get(doc.category)!, doc.category === 'laws' ? lawGroup : undefined, (slug) => bySlug.get(slug));
    if ('skip' in result) rows.push({ unit: 'next', id: doc.slug, state: result.skip ? 'na' : 'ng', detail: result.skip || '出さない理由が無い' });
    else {
      const target = result.next.doc;
      const hash = decodeURIComponent(result.next.href.split('#')[1] ?? '');
      const bad = result.next.href === getPublicDocPath(doc.slug) ? '自分へ戻る'
        : target && !bySlug.has(target.slug) ? '公開していない記事へ送る'
        : target && hash && !headingIds(target.slug).has(hash) ? `見出しが無い: ${result.next.href}`
        : target && target.category !== doc.category && result.next.rule !== 'explicit' ? `別の分類（${target.category}）へ送る` : '';
      rows.push({ unit: 'next', id: doc.slug, state: bad ? 'ng' : 'ok', detail: bad || `${result.next.rule} ${result.next.href}` });
    }

    const image = getCardImage(doc);
    rows.push({ unit: 'thumbnail', id: doc.slug, state: image.tile || image.band ? 'ok' : 'ng', detail: image.tile ? `tile:${image.tile.kind}` : image.band ? 'photo' : '記事に合う画像の割当てが無い' });
    rows.push({ unit: 'resume', id: doc.slug, state: isResumable(doc) ? 'ok' : 'na', detail: isResumable(doc) ? '続きの対象' : '試験の学習記事でない' });
  }
  for (const slug of Object.keys(nextData.pages)) if (!bySlug.has(slug)) rows.push({ unit: 'next', id: slug, state: 'ng', detail: 'primary-next.json に公開していない記事がある' });
  return rows;
}

const onSale = (p: Product) => (p.channel === 'note' ? Boolean(getMagazine(p.id as MagazineId) && !getMagazine(p.id as MagazineId)!.retiredAt)
  : p.channel === 'kindle' ? p.catalog.status === 'live' : p.channel === 'coconala' ? p.catalog.status === 'listed' : false);

/** 販売中の全商品に、対象・形・画像と無料の見本がある */
function auditProducts(input: AuditInput): AuditRow[] {
  const sampleOf = input.sampleOf ?? materialSample;
  const published = new Set(input.docs.filter((d) => d.published !== false).map((d) => d.slug));
  const rows: AuditRow[] = [];
  const used = new Set<string>();
  for (const p of input.products ?? (productsData.products as Product[])) {
    if (!onSale(p)) { rows.push({ unit: 'sample', id: p.id, state: 'na', detail: `販売していない（${p.catalog.status ?? p.channel}）` }); continue; }
    if (p.channel === 'note') {
      const identity = materialIdentity(p.id);
      const problem = !identity ? '対象と形が決まらない' : !noteCtaImage(p.id) ? '教材の画像が無い' : '';
      rows.push({ unit: 'material', id: p.id, state: problem ? 'ng' : 'ok', detail: problem || `${identity!.audience}／${identity!.form}` });
    }
    const sample = sampleOf(p.id);
    let problem = '';
    if (!sample) problem = '無料の見本の割当てが無い';
    else {
      used.add(sample.match);
      const body = published.has(sample.doc) ? input.body(sample.doc) : null;
      if (body === null) problem = `見本の記事が公開されていない: ${sample.doc}`;
      else if (sample.sample && !(sample.sample in PRACTICE_SAMPLES)) problem = `知らない練習: ${sample.sample}`;
      else if (sample.sample && !body.includes(`<PracticeSample id="${sample.sample}"`)) problem = `記事に練習が無い: ${sample.sample}`;
      else if (sample.hash && !extractHeadings(body, 2, 4).some((h) => h.id === sample.hash)) problem = `見出しが無い: #${sample.hash}`;
    }
    rows.push({ unit: 'sample', id: p.id, state: problem ? 'ng' : 'ok', detail: problem || `${sample!.kind} ${getPublicDocPath(sample!.doc)}${sampleHash(sample!)}` });
  }
  if (!input.products) for (const rule of samplesData.rules) if (!used.has(rule.match)) rows.push({ unit: 'sample', id: rule.match, state: 'ng', detail: 'どの商品にも当たらない行' });
  return rows;
}

export function auditLearningEntry(input: AuditInput): AuditRow[] {
  return [...auditGoals(input), ...auditDocs(input), ...auditProducts(input)];
}

export function loadDocMetas(root: string): DocMeta[] {
  const { docs } = JSON.parse(readFileSync(join(root, 'src/config/doc-meta-index.json'), 'utf8')) as { docs: Record<string, DocMeta> };
  return Object.entries(docs).map(([slug, meta]) => ({ ...meta, slug }));
}
