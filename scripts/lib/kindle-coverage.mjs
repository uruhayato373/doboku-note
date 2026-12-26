/** Kindle の本（content/kindle/books/<id>/spec.json）が収録する note の原稿。本の前付けなど note 以外の原稿は入れない */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function kindleCoverage(root) {
  const dir = path.join(root, 'content/kindle/books');
  return Object.fromEntries(readdirSync(dir).sort().flatMap((id) => {
    const spec = path.join(dir, id, 'spec.json');
    if (!existsSync(spec)) return [];
    const sources = (JSON.parse(readFileSync(spec, 'utf8')).sources ?? []).filter((s) => typeof s === 'string' && s.startsWith('content/note/'));
    return [[id, sources]];
  }));
}
