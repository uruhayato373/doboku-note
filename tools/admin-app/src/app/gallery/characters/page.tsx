import { PageHead } from '@/components/ui';
import CharacterCatalog from '@/components/CharacterCatalog';
import { findRepoRoot } from '@/lib/repo-root';
import { readCharacterCatalog } from '../../../../../../scripts/lib/character-catalog.mjs';

export const dynamic = 'force-dynamic';

export default function CharactersPage() {
  try {
    const catalog = readCharacterCatalog(findRepoRoot());
    return <>
      <PageHead title="キャラクター素材" sub={catalog.name} />
      <CharacterCatalog catalog={catalog} />
    </>;
  } catch {
    return <>
      <PageHead title="キャラクター素材" />
      <div className="empty" role="alert">ポーズの一覧を読み込めません。</div>
    </>;
  }
}
