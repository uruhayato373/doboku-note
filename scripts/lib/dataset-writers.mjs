/**
 * dataset-writers.mjs — データセットごとの「書き手」の宣言（DN-1240）。台帳 scripts/lib/datasets.mjs が読み込み、各行の writer・writerNote に合成する。
 *
 * なぜ要るか: 台帳は「どのファイルが何のデータか」を決めるが、「誰が書くか」が無かった。価格の正本を 3 体のエージェントが書く、
 * 実験の台帳に書き手が 4 つある、といった重なりが散文の中でしか分からず、照合できなかった（2026-11-18 の役割分担の見直し・DN-1240）。
 * 書き手はここだけに書く。config/automations.json は書く先を持たない（管理画面・検査はここからの逆引き）。
 *
 * 書き手の書き方（接頭辞つき）:
 *   script:<npm script 名>      書き込む実装（package.json の scripts に実在）
 *   file:<リポジトリ相対パス>   書き込む実装で、npm script を持たないスクリプト
 *   automation:<id>             定期実行で書く（config/automations.json の id。土曜の収集は weekly-review）
 *   skill:<名前>                スキルの手順で、親がファイルを直接書き換える
 *   agent:<名前>                エージェントがファイルを直接書き換える
 *   human                       運営者か親が手で編集する（設定・一回きりの調査）
 * スキル・エージェントが npm script を呼ぶだけのときは、書き手は script: で書く（呼ぶ側は書き手にしない）。
 *
 * 値は配列か { writer: [...], note: '…' }。automation: 以外の書き手が 2 つ以上あるときは note が必須（どの欄・どの場面を誰が書くか）。
 * 分からない行は推測で書かず、載せない。載っていない行の数は .claude/config/dataset-writer-baseline.json が持ち、増やせない
 * （npm run check-datasets。埋めたら基準線を下げる）。依存ゼロに保つ（datasets.mjs が読む）。
 */

/** 書き手の接頭辞 → 画面に出す呼び名 */
export const WRITER_KINDS = {
  script: 'スクリプト',
  file: 'スクリプト',
  automation: '定期実行',
  skill: 'スキル',
  agent: 'エージェント',
  human: '手で編集',
};

export const WRITERS = {
  // ===== 戦略 =====
  'config.business-direction': ['skill:monthly-review'],
  'config.qualification-registry': ['skill:monthly-review'],
  'config.author-qualifications': ['human'],
  'config.practice-handbooks': ['human'],
  'config.standards-exam-links': ['human'],
  'config.same-topic-rules': ['human'],
  'config.exam-calendar': ['human'],
  'config.exam-formats': ['human'],
  'config.exam-stats': ['human'],
  'config.market-scan': ['skill:competitor-review'],
  'config.demand-map': ['skill:monthly-review'],
  'config.competitors': ['skill:competitor-review'],
  'config.competitor-positions': ['skill:competitor-review'],
  'config.issue-map': { writer: ['skill:weekly-review', 'skill:monthly-review'], note: '状態（state）と根拠（evidence）は週次レビュー、承認待ちの指標の移入は月次レビュー' },
  'config.operating-costs': ['human'],
  'config.channel-strategy': ['human'],
  'note.competitors': ['script:scout-note-competitors'],
  'coconala.competitors': ['script:scout-coconala-competitors'],
  'courses.competitors': ['human'],
  'coconala.blog-competitors': ['script:scout-coconala-blogs'],
  'coconala.market-research': ['script:coconala-research', 'automation:weekly-review'],
  'coconala.market-summary': ['script:coconala-research', 'automation:weekly-review'],
  'x.competitors': ['script:scout-x-competitors'],
  'x.bookmarks': { writer: ['file:scripts/x/x-bookmarks-collect.mjs', 'automation:weekly-review', 'skill:x-bookmarks'], note: '未判定の行は収集（土曜の収集の段 x-bookmarks）、summary・kind・verdict・reason・destination・triagedAt は /x-bookmarks の判定' },
  'instagram.competitors': ['script:scout-ig-competitors'],
  'youtube.competitors': ['script:scout-youtube-competitors'],
  'business.measurement': {
    writer: ['script:fetch-business-metrics', 'script:record-net-receipts', 'script:record-operating-costs', 'automation:fetch-metrics', 'automation:weekly-review'],
    note: 'サイトと販売の計測は fetch-business-metrics（CI の fetch-metrics）、受取額と費用は record-net-receipts・record-operating-costs（土曜の収集）',
  },
  'business.snapshot': ['script:business-review', 'automation:fetch-metrics'],
  'business.target': ['script:business-review'],
  'business.review': ['script:business-review'],
  'business.site-to-sales': ['script:report-site-to-sales'],
  'business.product-sales': ['script:product-sales', 'automation:weekly-review'],
  'business.checks-monthly': ['script:review-checks'],
  'business.checks-weekly': ['script:review-checks'],
  'business.experiments': {
    writer: ['script:measure-experiments', 'script:growth-triage', 'script:search-improvement', 'skill:nsm-experiment', 'automation:fetch-metrics'],
    note: '計測値（measurements）は measure-experiments（CI の fetch-metrics）。起票・開始・判定・中止は nsm-experiment。種類が search-strategy の実験だけ search-improvement。growth-triage は改善候補からの起票',
  },
  'business.weekly': ['file:scripts/reports/snapshot-weekly-metrics.mjs', 'automation:fetch-metrics'],
  'analysis.qualification-market': ['script:scan-qualification-market'],
  'analysis.civil-service-applicants': ['human'],

  // ===== 計画 =====
  'config.revenue-calendar': ['human'],
  'config.business-scenarios': ['human'],
  'config.channel-annual-plan': ['human'],
  'config.annual-roadmap': ['human'],
  'state.todo-claims': { writer: ['script:todo:claim', 'script:todo:complete', 'script:todo:release'], note: 'claim が記録を足し、complete と release が外す' },
  'state.weekly-review-draft': ['script:weekly-review:draft'],
  'state.code-audit-last': ['skill:code-audit'],
  'state.backlog-verify-status': ['script:check-backlog-verify'],

  // ===== 商品 =====
  'config.products': { writer: ['script:product'], note: '価格・公開状態の変更は npm run product だけ。note・ココナラ・KDP の運用スクリプトも同じ保存関数（scripts/lib/product-registry.mjs）を通す' },
  'config.product-lineup': ['human'],
  'config.sales-product-map': ['human'],
  'config.content-themes': ['human'],
  'config.note-funnel': ['human'],
  'config.site-cta-surfaces': ['human'],
  'config.material-samples': ['human'],
  'config.note-magazine-membership': ['human'],
  'config.note-price-consistency': ['human'],
  'config.note-intro-standard': ['script:product'],
  'config.note-covers': ['script:product'],
  'config.coconala-account': ['human'],
  'config.coconala-listings': ['human'],
  'config.coconala-blog': ['human'],
  'config.keiken-answer-sheet-limits': ['human'],
  'config.pe-answer-sheets': ['human'],
  'config.cce-essay-history': ['human'],
  'note.sales': {
    writer: ['script:note-sales-fetch', 'skill:record-sales', 'automation:weekly-review'],
    note: '当月分は note-sales-fetch（土曜の収集）が差し替える。運営者が貼った販売履歴は record-sales の手順で親が追記する',
  },
  'note.magazines': ['automation:weekly-review'],
  'note.status': ['script:verify-note-status', 'automation:weekly-review'],
  'note.sync-log': ['script:note-sync-routine', 'automation:weekly-review'],
  'note.articles-pv': ['script:note-traffic-fetch', 'automation:weekly-review'],
  'note.traffic-period': ['script:note-traffic-fetch', 'automation:weekly-review'],
  'note.referrers': ['script:note-traffic-fetch', 'automation:weekly-review'],
  'kdp.royalties': ['script:kdp-report', 'automation:weekly-review'],
  'coconala.seller-profile': ['script:coconala-seller-profile', 'automation:weekly-review'],
  'coconala.revenue': ['script:coconala-revenue', 'automation:weekly-review'],
  'coconala.orders-snapshot': ['script:coconala-orders', 'automation:weekly-review'],
  'coconala.kpi': {
    writer: ['script:coconala-analytics', 'skill:coconala-status', 'automation:weekly-review'],
    note: '土曜の収集の coconala-analytics --append-kpi が追記する。運営者が数値を貼ったときだけ coconala-status の手順で親が 1 行足す',
  },
  'coconala.analytics': ['script:coconala-analytics', 'automation:weekly-review'],
  'coconala.resolved-inquiries': ['human'],
  'coconala.buyers': { writer: ['skill:coconala-order', 'human'], note: '受注・返信・納品のたびの log・assessments・quota・promises・nextProposal は /coconala-order、定期の終了日など画面で確かめた事実の補記は運営者' },
  'pastexams.inventory': ['script:past-exam-fetch'],
  'analysis.monetization-coverage': ['script:report-monetization-coverage', 'automation:fetch-metrics'],
  'analysis.monetization-report': ['script:report-monetization-coverage', 'automation:fetch-metrics'],
  'state.note-attachments-missing': ['script:check-note-attachments', 'automation:weekly-review'],

  // ===== アフィリエイト =====
  'config.affiliate-asp': ['human'],
  'config.a8-curated': ['human'],
  'config.a8-report-automation': ['human'],
  'config.career-funnel': ['human'],
  'config.affiliate-mats': ['human'],
  'config.affiliate-placements': ['human'],
  'config.cta-placements': ['human'],
  'a8.report-log': ['script:a8-ui:normalize', 'automation:weekly-review'],
  'a8.catalog': ['skill:scout-asp'],
  'a8.ui-last-run': ['script:a8-ui:fetch', 'automation:weekly-review'],
  'a8.ui-raw': { writer: ['script:a8-ui:fetch', 'script:a8-ui:normalize'], note: 'CSV は a8-ui:fetch、正規化した結果は a8-ui:normalize' },
  'moshimo.reports': ['script:moshimo-report', 'automation:weekly-review'],
  'affiliate.layout-shots': ['script:affiliate:shots'],
  'affiliate.catalog': { writer: ['script:affiliate:apply', 'script:affiliate:status'], note: '提携の申請結果は affiliate:apply、提携状態の照合結果は affiliate:status --write' },
  'analysis.career-funnel': ['script:report-career-funnel', 'automation:fetch-metrics'],
  'analysis.career-funnel-report': ['script:report-career-funnel', 'automation:fetch-metrics'],
  'analysis.career-funnel-baseline': ['script:report-career-funnel', 'automation:fetch-metrics'],
  'analysis.buildjob-report': ['script:report-buildjob-affiliate'],
  'analysis.affiliate-opportunities': ['human'],
  'analysis.affiliate-research': ['human'],

  // ===== サイト（検索の集客） =====
  'ga4.reports': ['automation:fetch-metrics'],
  'ga4.admin-inventory': ['automation:fetch-metrics'],
  'gsc.reports': ['automation:fetch-metrics', 'automation:index-coverage'],
  'gsc.daily': ['script:fetch-search-daily', 'automation:cloudflare-metrics'],
  'gsc.search-decisions': ['script:record-search-decision'],
  'ga4.daily': ['script:fetch-search-daily', 'automation:cloudflare-metrics'],
  'config.search-monitor': ['human'],
  'gsc.sitemaps': ['automation:fetch-metrics'],
  'gsc.index-coverage-history': ['automation:index-coverage'],
  'gsc.url-inspection': ['file:scripts/search/inspection-cycle.mjs', 'automation:index-coverage'],
  'gsc.indexing-priority': ['script:gsc-indexing:priority', 'automation:index-coverage'],
  'gsc.indexing-priority-list': ['script:gsc-indexing:priority', 'automation:index-coverage'],
  'gsc.indexing-requests': ['script:gsc-indexing:request', 'automation:weekly-review'],
  'gsc.indexing-history': ['script:gsc-indexing:request', 'automation:weekly-review'],
  'psi.batch': ['script:fetch-psi-data', 'automation:psi-audit'],
  'analysis.seo-build-summary': ['automation:seo-build-summary'],
  'analysis.seo-meta': ['script:check-seo-meta'],
  // ===== そのほか（自動化の台帳 config/automations.json の writes から移した分・公開の事実の台帳） =====
  'state.weekly-collect': ['automation:weekly-review'],
  'state.improvements': ['automation:weekly-review'],
  'cloudflare.zone': ['automation:cloudflare-metrics'],
  'state.cloudflare-zone-config': ['automation:cloudflare-metrics'],
  'rum.web-vitals': ['automation:fetch-metrics'],
  'analysis.quiz-premium-funnel': ['automation:fetch-metrics'],
  'analysis.growth-pack': ['automation:fetch-metrics'],
  'analysis.growth-digest': ['automation:fetch-metrics'],
  'bing.snapshots': ['automation:fetch-metrics'],
  'youtube.analytics': ['automation:fetch-metrics'],
  'analysis.psi-report': ['automation:psi-audit'],
  'youtube.own-videos': ['automation:youtube-own-metrics'],
  'registry.youtube': {
    writer: ['script:registry', 'script:media', 'automation:youtube-single-publish', 'automation:youtube-reschedule-batch'],
    note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）。予約と公開の自動化も同じ 2 本を通す',
  },
  'registry.instagram': { writer: ['script:registry', 'script:media'], note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）' },
  'registry.x': { writer: ['script:registry', 'script:media'], note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）' },
  // ===== 基準線から移した分（2026-12-25） =====
  // --- 設定（コードに書き手が無く、人が直す） ---
  'config.exam-day-pages': ['human'],
  'config.content-rules': ['human'],
  'config.page-quality-profiles': ['human'],
  'config.site-visual-review': ['human'],
  'config.search-strategy': ['human'],
  'config.seo-meta-config': ['human'],
  'config.standards-page-density': ['human'],
  'config.growth-cycle': ['human'],
  'config.indexnow': ['human'],
  'config.google-console-automation': ['human'],
  'config.ga4-admin-desired-state': ['human'],
  'config.psi-config': ['human'],
  'config.psi-urls': ['human'],
  'config.utm-templates': ['human'],
  'config.image-limits': ['human'],
  'config.public-view-breakpoints': ['human'],
  'config.standards-structure': ['human'],
  'config.ogp-settings': ['human'],
  'config.x-account': ['human'],
  'config.x-reply-trial': ['human'],
  'config.x-repost': ['human'],
  'config.ig-account': ['human'],
  'config.instagram-pinned': ['human'],
  'config.character-poses': ['human'],
  'config.image-generation': ['human'],
  'config.video-brand': ['human'],
  'config.video-content': ['human'],
  'config.youtube-delivery': ['human'],
  'config.youtube-production-disclosure': ['human'],
  'config.youtube-formats': ['human'],
  'config.youtube-shorts-formats': ['human'],
  'config.ig-genba-reels': ['human'],
  'config.video-auto-publish': ['human'],
  'config.content-registry': ['human'],
  'config.reference-sources': ['human'],
  'config.policy-registry': ['human'],
  'config.content-series': ['human'],
  'config.admin-pages': ['human'],
  'config.domains': ['human'],
  'config.asset-storage': ['human'],
  'config.drive-vault': ['human'],
  'config.git-binary-policy': ['human'],
  'config.disk-hygiene': ['human'],
  'config.local-resources': ['human'],
  'config.workflow-health': ['human'],
  'config.automations': ['human'],
  'config.cloudflare': ['human'],
  // --- 設定（スクリプトも書く） ---
  'config.kdp-memo': { writer: ['agent:kindle-book-composer', 'human'], note: '各本の販売文（books[id]）は kindle-book-composer、そのほかの欄は手で直す' },
  'config.figure-canvas': { writer: ['human', 'script:check-figure-canvas'], note: '移行待ちの一覧（guard.migrationAllowlist）は check-figure-canvas --sync-allowlist、規格は手で直す' },
  'config.figure-sources': { writer: ['script:gen-article-photo', 'script:figure-review-queue', 'human'], note: '生成した写真の行は gen-article-photo、図の目視判定に伴う行は figure-review-queue、資格ごとの元素材の記録は手で直す' },
  'config.ogp-backgrounds': ['script:ogp-backgrounds'],
  'config.site-thumbnails': { writer: ['file:scripts/build/generate-site-thumbnails.mjs', 'script:site-thumbs'], note: 'ページの行と版は generate-site-thumbnails、不合格の指摘の反映は site-thumbs' },
  'config.egov-laws': ['script:egov-laws'],
  'config.content-series-basis': ['script:build-series-basis'],
  // --- コンテンツ台帳 ---
  'registry.works': { writer: ['script:registry', 'script:video-factory'], note: '作品の行は台帳の入口 registry、動画の量産で足す行は video-factory' },
  'registry.threads': { writer: ['script:registry', 'script:media'], note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）' },
  'registry.tiktok': { writer: ['script:registry', 'script:media'], note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）' },
  'registry.media': { writer: ['script:registry', 'script:media'], note: '公開の事実は npm run registry、媒体の記録は npm run media だけが書く（content-registry.md）' },
  // --- data/ ---
  'coconala.orders': { writer: ['skill:coconala-order', 'human'], note: '受注の追記は coconala-order の手順、納品・クローズの欄は運営者' },
  'coconala.thumb-approved': ['human'],
  'x.own-posts': { writer: ['script:registry', 'script:x-own-metrics'], note: '画面で見た投稿の記録は registry の record-x-posts。x-own-metrics の採取は 2026-12-31 から止め、過去の記録の集計だけに使う' },
  'x.reposted': ['file:scripts/x-repost/x-repost-exec.ts'],
  'x.reply-log': ['script:x-reply-log'],
  'instagram.insights': ['script:fetch-ig-insights'],
  'ga4.admin-history': { writer: ['script:ga4-admin:check', 'script:ga4-admin:apply'], note: '同じスクリプトの点検（check）と反映（apply）がどちらも 1 行足す' },
  'ga4.ui-last-run': ['script:ga4-ui:fetch'],
  'ga4.ui-raw': ['script:ga4-ui:fetch'],
  'gsc.url-inspection-single': ['script:inspect-url'],
  'gsc.ui-last-run': ['script:gsc-ui:fetch', 'automation:weekly-review'],
  'gsc.ui-history': ['script:google-console:normalize', 'automation:weekly-review'],
  'gsc.ui-diff': ['script:google-console:normalize', 'automation:weekly-review'],
  'gsc.ui-urls': ['script:google-console:normalize', 'automation:weekly-review'],
  'gsc.ui-raw': { writer: ['script:gsc-ui:fetch', 'script:google-console:normalize', 'automation:weekly-review'], note: 'CSV は gsc-ui:fetch、正規化した結果は google-console:normalize' },
  'gsc.ui-adhoc': ['script:google-console:normalize'],
  'pastexams.question-ledger': ['script:sync-past-exam-ledger'],
  'r2.delete-list': ['human'],
  'analysis.growth-triage': ['script:growth-triage'],
  // --- .claude/state/（作業状態） ---
  'state.readme': ['human'],
  'state.dispatch-log': { writer: ['script:todo:complete', 'script:backlog'], note: '完了は todo:complete、やらないと決めた記録（dropped）などは backlog' },
  'state.backlog-audit-log': ['script:check-backlog-health'],
  'state.mechanical-screen': ['file:scripts/quality-cycle/cem/quality-cycle.mjs'],
  'state.quality-scores': { writer: ['file:scripts/quality-cycle/cem/merge-scores.mjs', 'file:scripts/quality-cycle/cem/record-verify.mjs', 'file:scripts/maint/bulk-score.mjs'], note: '採点の取り込みは merge-scores、再検証は record-verify、一括の機械採点は bulk-score' },
  'state.quality-cycle-state': { writer: ['file:scripts/quality-cycle/cem/log-rewrite.mjs', 'file:scripts/quality-cycle/cem/record-verify.mjs'], note: '書き直しの記録は log-rewrite、再検証は record-verify' },
  'state.civil-quality-scores': ['file:scripts/quality-cycle/civil-textbook/merge-scores.mjs'],
  'state.civil-quality-cycle-state': ['file:scripts/quality-cycle/civil-textbook/log-rewrite.mjs'],
  'state.broken-explanations': ['file:scripts/check-mdx/rules/explanations/audit.mjs'],
  'state.primary-answer-distribution': ['file:scripts/reports/analyze-primary-answers.mjs'],
  'state.content-expansion': ['human'],
  'state.proofread-learnings': ['skill:distill-proofread-learnings'],
  'state.pdf-mdx-audit': ['file:scripts/checks/audit-pdf-vs-mdx.mjs'],
  'state.exam-keyword-audits': ['skill:audit-exam-mapping'],
  'state.exam-keyword-map': { writer: ['file:scripts/exam-backlinks/bootstrap-exam-keyword-map.mjs', 'file:scripts/maint/apply-audit-result.mjs'], note: '初期の生成は bootstrap-exam-keyword-map、監査結果の反映は apply-audit-result' },
  'state.essay-keyword-frequency': ['file:scripts/reports/analyze-essay-keywords.mjs'],
  'state.keyword-summaries': ['file:scripts/build/build-keyword-summaries.mjs'],
  'state.pe-textbook-keyword-coverage-candidates': ['script:audit-pe-textbook-keyword-coverage'],
  'state.pe-first-stage-audit': ['skill:pe-first-stage-audit'],
  'state.pe-essay-review': ['skill:pe-essay-review'],
  'state.figure-audit': ['file:scripts/checks/audit-exam-figures.mjs'],
  'state.figure-provenance': ['script:build-figure-provenance'],
  'state.figure-text-audit': ['script:audit-figure-text'],
  'state.svg-audit': ['script:audit-svg'],
  'state.svg-catalog': ['script:build-svg-catalog'],
  'state.quality-baselines': { writer: ['script:update-content-quality-baseline', 'script:check-knip-ratchet', 'script:update-image-baseline', 'script:check-git-binary-policy', 'script:check-figure-crop', 'script:check-agent-descriptions', 'script:check-architecture'], note: '基準線はファイルごとに対応する検査が書き直す（lint・knip・image・git-binary・figure-crop・agent-descriptions・architecture の順）' },
  'state.quality-history': ['script:quality-snapshot'],
  'state.gemini-trial': ['script:gemini-scoring-trial'],
  'state.quality-census': ['script:quality-census'],
  'state.quality-census-history': ['script:quality-census'],
  'state.quality-latest-report': ['script:check-content-quality'],
  'state.quality-audit-latest': ['script:quality:audit'],
  'state.quality-image-audit': ['script:check-image-assets'],
  'state.ai-image-review-ledger': { writer: ['script:check-image-origin', 'script:gen-article-photo', 'script:registry', 'file:scripts/build/generate-site-thumbnails.mjs', 'script:site-thumbs'], note: '判定の記録は check-image-origin record-ai、生成した写真は gen-article-photo、ショートの表紙の行は registry、サイト内サムネイルは生成が generate-site-thumbnails・判定が site-thumbs' },
  'state.video-agent-reviews': ['script:video-review'],
  'state.video-audio-checks': ['script:video-factory'],
  'state.figure-review-ledger': ['script:figure-review-queue'],
  'state.standards-visual-review': ['script:standards-visual-review'],
  'state.site-visual-review': ['script:site-visual-review'],
  'state.figure-crop-report': ['script:check-figure-crop'],
  'state.playwright-auth-wiring': ['script:check-playwright-auth-wiring:strict'],
  'state.repo-assets-baseline': ['script:audit-repo-assets'],
  'state.repo-assets-report': ['script:audit-repo-assets'],
  'state.repo-assets-audit': ['script:audit-repo-assets'],
  'state.improvements-evidence': ['script:search-growth:cem-plan'],
  'state.improvements-topic': ['script:search-growth:cem-plan'],
  'state.search-growth-report': ['script:search-growth:report'],
  'state.search-growth-raw': ['script:search-growth:report'],
  'state.content-ledger': ['script:content-ledger'],
  'state.drive-manifest': { writer: ['script:drive-vault-sync', 'file:scripts/storage/drive-connector-register.mjs', 'script:record-reference-book-artifacts', 'script:record-reference-book-crops', 'script:build-reference-book-pages', 'script:build-standards-page-images'], note: '同期は drive-vault-sync、コネクターで転送した分は drive-connector-register、書籍・基準書のページ画像は作るスクリプトがそれぞれの行を足す' },
  'state.drive-trash': ['script:youtube-renders:prune'],
  'state.media-lost': ['human'],
  'state.r2-manifest': { writer: ['script:asset-offload', 'script:build-standards-ogp', 'script:update-ogp-srchash', 'automation:ogp-supply'], note: 'アセットの登録は asset-offload、章の OGP は build-standards-ogp、記事の OGP は update-ogp-srchash' },
  'state.ocr-audit': ['file:scripts/content/detect-ocr-suspects.mjs'],
  'state.note-published': ['script:build-note-catalog'],
  'state.note-attachment-loss': { writer: ['file:scripts/note/note-update-body.mjs', 'file:scripts/note/note-attach-batch.mjs', 'automation:weekly-review'], note: '本文の更新で外れた添付は note-update-body が足し、付け直しは note-attach-batch が外す' },
  'state.note-attach-done': { writer: ['file:scripts/note/note-update-body.mjs', 'file:scripts/note/note-attach-batch.mjs'], note: '本文の更新時の付け直しは note-update-body、まとめての添付は note-attach-batch' },
  'state.note-republish-hashes': { writer: ['script:note-update-body', 'file:scripts/lib/note-republish-hash.mjs', 'automation:weekly-review'], note: '反映した記事の行は note の運用スクリプトが共通の保存関数（note-republish-hash）で書く' },
  'state.note-swap-banner-done': ['script:note-swap-author-banner'],
  'state.note-update-aborted': { writer: ['script:note-update-body', 'script:note-patch-body', 'automation:weekly-review'], note: '中断の追加と解除は note-update-body。note-patch-body は、部分更新で反映できた記事の行を外すだけ' },
  'state.video-publication-verify': ['script:verify-video-publication'],
  'state.x-repost-queue': { writer: ['file:scripts/x-repost/x-repost-discover.ts', 'agent:x-repost-curator'], note: '候補は x-repost-discover、承認の一覧は x-repost-curator' },
  'state.registry-reconcile': ['script:registry-reconcile', 'automation:youtube-single-publish'],
  'state.book-coverage': ['script:audit-reference-book-coverage'],
  'vault.book-coverage-candidates': ['script:audit-reference-book-coverage'],
};

/** 1 行の宣言を { writer, writerNote } に揃える。載っていなければ空 */
export function writerDeclOf(id) {
  const v = WRITERS[id];
  if (!v) return {};
  if (Array.isArray(v)) return { writer: v };
  return { writer: v.writer, ...(v.note ? { writerNote: v.note } : {}) };
}

/** 'script:product' → { kind: 'script', name: 'product' }。human は name が空。形が違えば null */
export function parseWriter(value) {
  if (value === 'human') return { kind: 'human', name: '' };
  const m = /^(script|file|automation|skill|agent):(.+)$/.exec(String(value ?? ''));
  return m ? { kind: m[1], name: m[2] } : null;
}

/**
 * 書き手の宣言の違反を返す（pure）。known: { scripts, files, automations, skills, agents } はそれぞれ実在する名前の Set
 * （files だけは (path) => boolean の関数）。
 */
export function writerProblems(row, known) {
  const problems = [];
  const writers = row.writer;
  if (writers === undefined) {
    if (row.writerNote) problems.push('writerNote だけがあり writer が無い');
    return problems;
  }
  if (!Array.isArray(writers) || writers.length === 0) return ['writer は 1 つ以上の配列で書く'];
  if (new Set(writers).size !== writers.length) problems.push('writer に同じ値が 2 回ある');
  for (const w of writers) {
    const p = parseWriter(w);
    if (!p) { problems.push(`writer「${w}」の形が違う（script:・file:・automation:・skill:・agent: か human）`); continue; }
    if (p.kind === 'script' && !known.scripts.has(p.name)) problems.push(`writer「${w}」が package.json の scripts に無い`);
    if (p.kind === 'file' && !known.files(p.name)) problems.push(`writer「${w}」のファイルが無い`);
    if (p.kind === 'automation' && !known.automations.has(p.name)) problems.push(`writer「${w}」が自動化の台帳（データセット config.automations）に無い`);
    if (p.kind === 'skill' && !known.skills.has(p.name)) problems.push(`writer「${w}」のスキルが .claude/skills に無い`);
    if (p.kind === 'agent' && !known.agents.has(p.name)) problems.push(`writer「${w}」のエージェントが .claude/agents に無い`);
  }
  const hands = writers.filter((w) => !String(w).startsWith('automation:'));
  if (hands.length >= 2 && !row.writerNote) problems.push(`書き手が ${hands.length} つある（${hands.join('・')}）。どの欄・どの場面を誰が書くかを note に書く`);
  return problems;
}

/**
 * 未記入の基準線との食い違いを返す（pure）。rows は DATASETS、baseline は未記入を許す id の配列。
 * 基準線に無い未記入（＝新しい行に書き手が無い）と、基準線に残った記入済み・台帳に無い id（＝下げ忘れ）の両方を止める。
 */
export function writerBaselineProblems(rows, baseline) {
  const allowed = new Set(baseline);
  const ids = new Set(rows.map((x) => x.id));
  const missing = rows.filter((x) => !x.writer).map((x) => x.id);
  const problems = [];
  for (const id of missing) if (!allowed.has(id)) problems.push(`${id}: 書き手が無い。scripts/lib/dataset-writers.mjs の WRITERS に書く（新しいデータセットは書き手が必須）`);
  for (const id of allowed) {
    if (!ids.has(id)) problems.push(`基準線の ${id} は台帳に無い。missing から消す`);
    else if (!missing.includes(id)) problems.push(`基準線の ${id} は書き手を書いたので missing から消す（基準線を下げる）`);
  }
  return { problems, missing };
}

/** 自動化の id → それが書くデータセットの id（台帳の順）。rows は DATASETS */
export function datasetsWrittenByAutomation(rows, automationId) {
  return rows.filter((x) => (x.writer ?? []).includes(`automation:${automationId}`)).map((x) => x.id);
}
