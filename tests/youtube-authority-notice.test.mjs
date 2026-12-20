// YouTube の制作表記（保有資格つき・DN-0110）が保有資格の正本から作られ、旧表記も公開前の照合で通ることを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { qualificationLabel } from '../scripts/lib/qualification-names.mjs';
import { renderAuthorityNotice, authorityNotice, acceptedAuthorityNotices } from '../scripts/lib/youtube-authority-notice.mjs';

const registry = { qualifications: [
  { id: 'pe-a', label: '技術士（建設部門）' },
  { id: 'pe-b', label: '技術士（総合技術監理部門）' },
  { id: 'c1', label: '1級土木施工管理技士' },
] };

test('技術士の部門を1つに束ね、ほかの資格を「保有しています」に並べる', () => {
  const text = renderAuthorityNotice(registry, ['c1', 'pe-a', 'pe-b']);
  assert.match(text, /^【この動画の制作について】\n本動画は、技術士（建設部門・総合技術監理部門）の著者が/);
  assert.match(text, /著者はほかに、1級土木施工管理技士を保有しています。/);
});

test('技術士の部門が無ければ止める', () => {
  assert.throws(() => renderAuthorityNotice(registry, ['c1']));
});

test('正本の保有資格がすべて新表記に入る', () => {
  const text = authorityNotice(REPO_ROOT);
  const reg = readDataset(REPO_ROOT, 'config.qualification-registry');
  for (const id of readDataset(REPO_ROOT, 'config.author-qualifications').qualifications) {
    const label = qualificationLabel(reg, id);
    const part = label.match(/^技術士（(.+)）$/)?.[1] ?? label;
    assert.ok(text.includes(part), `${label} が制作表記に無い`);
  }
});

test('公開前の照合は新表記と、承認済みの動画が持つ旧表記の両方を認める', () => {
  const accepted = acceptedAuthorityNotices(REPO_ROOT);
  assert.equal(accepted[0], authorityNotice(REPO_ROOT));
  assert.equal(accepted[1], readDataset(REPO_ROOT, 'config.youtube-production-disclosure').authorityNotice);
});
