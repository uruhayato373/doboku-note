---
title: 新しい17章の公開チェック表（A-76〜A-92）
---

# 新しい17章の公開チェック表（A-76〜A-92）

波ごとに、公開する記事・逆向きのリンクを足す所・公開の直前に確かめ直す事を並べる。日程と判定の決まりは[プラン](./municipal-civil-engineer-drive-plan-2026-12.md)の §8 と §10。公開した波はこの表から消し、全部終わったらファイルごと消す。

逆向きのリンクは、公開前の記事へ張ると検査が止めるので、公開と同じ変更で足す。リンク元の題名と冒頭は変えない。

## 準備の状態（2026-12-24）

記事の公開への切り替え・下の「リンクを足す」・既存記事への追記は、波ごとのブランチに入れてある。前の波の上に積んであるので、1 から順に入れる。

| ブランチ | 公開日と中身 |
|---|---|
| `feature/practice-wave1` | 1/5。第1波3本、河川の手引き、実務トップの棚 |
| `feature/practice-wave2` | 1/12。第2波4本、災害査定の記事の更新 |
| `feature/practice-wave3` | 1/18。第3波3本、道路の既存記事3本への追記 |
| `feature/practice-wave4` | 1/26。第4波4本、道路の手引き、港湾・水道・下水道の既存記事4本への追記 |
| `feature/practice-wave5` | 2/1。第5波3本、論文の記事6本と河川の点検の記事への追記 |
| `feature/practice-wave6` | 2/8。残りの既存記事5本への追記 |

### 法改正の原稿（1/12 に反映）

ブランチ `feature/law-2027-01-12`（2026-12-25 作成）。下水道法等の一部を改正する法律（令和8年法律第65号）が令和9年1月12日に施行された後の条文で、記事13本と図2枚を書いてある。**1/12 より前に develop へ入れない**。新しい条へのリンクが23か所あり、e-Gov の写しを取り直すまで `npm run egov-laws` が不合格になるので、早く入れると CI が止める。波の公開を見送る場合も、これは 1/12 に行う。

1. e-Gov で下水道法・道路法の施行日の版が現行になったことを確かめる。原稿は 2026-12-25 に取得した施行日の版と照合してある。
2. develop（公開済みなら第1波・第2波を含む）を取り込み、`npm run refresh-indexes`。
3. `npm run egov-laws -- --sync` で写しを取り直し、`npm run egov-laws` が違反0件になることを確かめる。
4. 記事の `dateModified` を公開日にする。コミットのフックが日付を入れるので、いまは 2026-12-25 になっている。
5. `npm run quality:audit:ci`、PR、`npm run deploy:main`。本番で `/laws/sewerage-act`・`/laws/road-act`・`/practice/road-occupancy-permit-review`・`/practice/sewerage-and-stormwater` と図2枚を確かめる。

第4波より後のブランチとは、water-ppp の `dateModified` の1行だけがぶつかる。波の側の日付を取る。ほかの波とはぶつからない（2026-12-25 に試した）。

公開する日にすること:

1. その波のブランチに develop を取り込む。`public/_redirects` と `src/config/category-curriculum.json` がぶつかったら develop 側を取り、`npm run refresh-indexes` で作り直す。
2. 日がずれたら、その波の記事の `publishedAt` と `dateModified` を実際の公開日にする。
3. `npm run quality:audit:ci` を通し、PR で develop に入れ、`npm run deploy:main`。exit 0 だけを成功とする。
4. 本番の URL を `curl` で開き、`<main>` と主題の語、図2枚を確かめ、索引登録を依頼する。

公開前の確かめ直し16件は済んだ。公表資料で確かめられなかったのは、国水防第536号（一箇所工事の取扱い）の本文と、漁港の実施要領の運用の令和7年3月31日改正の原文の2件。どちらも記事では断定せず、確認先を示している。

## 第1波（1/5〜1/8。棚と河川の手引きも同じ日に公開する）

### A-76 施工体制台帳の書き方 — 作成義務・記入欄・添付書類と、差し戻される箇所

- 記事: `content/site/civil-practice/construction-system-ledger-entries/article.mdx` → `/practice/construction-system-ledger-entries`
- リンクを足す: site-organization-engineer-assignment — 「最初に確かめるのは、台帳が要るかどうか」の節に、欄の書き方の章への1文
- リンクを足す: safety-document-cross-check — 「台帳の添付書類は、契約の連鎖分と元請の技術者分に分けて揃える」の節に、台帳の欄の書き方への1文
- リンクを足す: site-organization-ledger-vs-subcontract-dates — 「並べる日付は四つ」の節に1文
- リンクを足す: 関東の電子書類作成マニュアルの章 /standards/kanto/manual/2-1 の側からの導線（章の本文は原本なので、関連リンクの枠で足す）

### A-77 施工体系図の書き方 — 台帳から図に移す項目と、掲示する場所

- 記事: `content/site/civil-practice/construction-system-diagram/article.mdx` → `/practice/construction-system-diagram`
- リンクを足す: site-visit-basics — 「施工体系図は、現場の外から見える所にも掲げさせる」の節に、図の書き方の章への1文
- リンクを足す: site-organization-engineer-assignment — 体系図の掲示の段落に1文
- リンクを足す: construction-plan-document — 体系図が施工計画書に載る箇所に1文（執筆時に節を確かめる）

### A-78 作業員名簿の書き方 — 資格・社会保険・年齢の欄と、入場前の確認

- 記事: `content/site/civil-practice/worker-roster-entries/article.mdx` → `/practice/worker-roster-entries`
- リンクを足す: safety-document-cross-check — 「入場前に、名簿の資格欄と担当作業を照合する」の節に、欄の書き方の章への1文
- リンクを足す: ccus-kentaikyo-site — 作業員名簿の立場の欄の段落に1文
- リンクを足す: foreign-workers-site-check — 台帳の従事の状況の段落に1文

## 第2波（1/12〜1/15）

### A-79 早期確認型査定とは — 通常の災害査定との違いと、使う判断

- 記事: `content/site/civil-practice/early-confirmation-disaster-assessment/article.mdx` → `/practice/early-confirmation-disaster-assessment`
- リンクを足す: disaster-recovery-assessment — 「大規模災害では、査定の手続が簡素になる」の節に、市町村の箇所が多いときの早期確認型査定への1文
- リンクを足す: disaster-recovery-assessment — 「査定は、机上と実地に分かれて受ける」の節に、二段階で受ける方式があることへの1文

### A-80 水道施設の災害復旧と査定 — 応急復旧から国庫負担の申請まで

- 記事: `content/site/civil-practice/waterworks-disaster-recovery/article.mdx` → `/practice/waterworks-disaster-recovery`
- リンクを足す: waterworks-business — 「災害時の応急給水と復旧は、関係者が協力して進める」の節に、復旧費の国庫負担と査定への1文
- リンクを足す: disaster-recovery-assessment — 「国庫負担の対象かは、災害と施設の要件で決まる」の節に、水道施設も対象になったことと本記事への1文（同節の施設の列挙に水道が無い）
- リンクを足す: regional-disaster-plan-flood-fighting — 「災害協定で、建設業者の応急対策を決めておく」の節に、水道の応急復旧への1文

### A-81 宅地に流れ込んだ土砂は誰が片付けるか — 堆積土砂排除事業と災害廃棄物の分け方

- 記事: `content/site/civil-practice/sediment-removal-project/article.mdx` → `/practice/sediment-removal-project`
- リンクを足す: disaster-recovery-assessment — 「対象外になる箇所を先に見分ける」の節に、宅地の堆積土砂は別の事業で扱う旨の 1 文
- リンクを足す: regional-disaster-plan-flood-fighting — 「災害協定で、建設業者の応急対策を決めておく」の節に、宅地の土砂撤去の業者確保の章への 1 文

### A-82 事前復興まちづくり計画の作り方 — 地域防災計画との違いと、土木担当が用意する資料

- 記事: `content/site/civil-practice/pre-disaster-reconstruction-plan/article.mdx` → `/practice/pre-disaster-reconstruction-plan`
- リンクを足す: regional-disaster-plan-flood-fighting — 「平時の備えは、点検・備蓄・訓練の三つ」の節に、復興の準備はこの章という 1 文
- リンクを足す: district-plan-location-optimization — 「防災指針が、治水や砂防の計画とつながる」の節に、被災後の市街地を考える事前復興の章への 1 文

## 第3波（1/18〜1/22。道路の手引きは 1/26 以降）

### A-83 道路啓開計画とは — 法律に入った内容と、市町村の道路担当が備えること

- 記事: `content/site/civil-practice/road-clearing-plan/article.mdx` → `/practice/road-clearing-plan`
- リンクを足す: regional-disaster-plan-flood-fighting — 「道路の車両移動は、道路管理者の権限」の節に、区間の優先順位は道路啓開計画で決めるという 1 文
- リンクを足す: national-prefecture-municipal-roles — 道路啓開の代行に触れる箇所に、啓開計画の章への 1 文
- リンクを足す: road-act — 「主な規定」に第22条の3の 1 行とこの章へのリンク
- リンクを足す: road-act-framework — 「特例で、管理者が入れ替わる」の節に、災害時の啓開の特例への 1 文

### A-84 無電柱化の進め方 — 電線共同溝・単独地中化・迂回配線の選び方と占用の制限

- 記事: `content/site/civil-practice/utility-pole-free-roads/article.mdx` → `/practice/utility-pole-free-roads`
- リンクを足す: road-occupancy-permit-review — 「申請書の7つの事項を、基準に当てはめる」の節に、電柱の占用を制限する道路への 1 文
- リンクを足す: landscape-planning-public-works — 「景観重要道路は、電線共同溝の指定にも特例がある」の節に、手続と費用はこの章という 1 文
- リンクを足す: road-act-framework — 「次に読む」にこの章を 1 行
- リンクを足す: A-83 の章 — 啓開ルートのリスクの整理の箇所に 1 文

### A-85 自転車通行空間の選び方 — 自転車道・専用通行帯・車道混在をどう決めるか

- 記事: `content/site/civil-practice/bicycle-network-plan/article.mdx` → `/practice/bicycle-network-plan`
- リンクを足す: road-structure-standards — 「生活道路の速度は、構造で抑える」の節に、自転車通行空間の形態選びの章への 1 文
- リンクを足す: road-act-framework — 公安委員会との調整に触れる節に 1 文

## 第4波（1/25〜1/29）

### A-86 群マネの始め方 — 広域と多分野の束ね方を市町村が決める順番

- 記事: `content/site/civil-practice/infrastructure-group-management/article.mdx` → `/practice/infrastructure-group-management`
- リンクを足す: social-infrastructure-overview — 「群マネの手引き Ver.1」の段落に、始め方の章への 1 文
- リンクを足す: road-inspection-longevity-plan — 「新技術・群マネ・包括委託は、補助で優先される」の節に 1 文
- リンクを足す: ppp-pfi-selection — 「小さな団体は、束ねて規模をつくる」の節に 1 文

### A-87 水の官民連携（ウォーターPPP）とは — レベル3.5の要件と、下水道担当が決めること

- 記事: `content/site/civil-practice/water-ppp/article.mdx` → `/practice/water-ppp`
- リンクを足す: ppp-pfi-selection — 「コンセッションは、運営権を設定し、利用料金で回す」の節に 1 文
- リンクを足す: sewerage-and-stormwater — 「令和8年の改正で、診断・公表・改築が管理者の仕事になる」の節に 1 文
- リンクを足す: waterworks-business — 「広域連携と官民連携の道は、法律に用意されている」の節に 1 文

### A-88 港湾の協働防護とは — 海面上昇に官民で備える計画と協定

- 記事: `content/site/civil-practice/port-collaborative-protection/article.mdx` → `/practice/port-collaborative-protection`
- リンクを足す: coast-port-administrators — 「港湾にも計画があります」の段落に、気候変動で港湾計画に高さの事項を書く制度への 1 文
- リンクを足す: laws/port-act — 港湾計画を説明する節に、協働防護計画の章への 1 文

### A-89 漁港施設等活用事業の進め方 — 海業で漁港を貸すときの計画と認定

- 記事: `content/site/civil-practice/fishing-port-facility-utilization/article.mdx` → `/practice/fishing-port-facility-utilization`
- リンクを足す: coast-port-administrators — 漁港の許可の節に、漁港を長期に貸して海業に使うときの章への 1 文
- リンクを足す: ppp-pfi-selection — 公の施設を民間に任せる方法の節に、漁港には専用の制度がある旨の 1 文
- リンクを足す: subsidized-facility-reuse-disposal-approval — 別の用途で使う相談の節に、漁港の活用事業は扱いが違う旨の 1 文

## 第5波（2/1〜2/5）

### A-90 水門・陸閘を減らす、閉めておく、自動で動かす — 操作員を守る対策の選び方

- 記事: `content/site/civil-practice/floodgate-consolidation-automation/article.mdx` → `/practice/floodgate-consolidation-automation`
- リンクを足す: coast-port-administrators — 「水門・陸閘の操作規則」の節に、操作する施設を減らす対策の章への 1 文
- リンクを足す: river-facility-inspection-operation — 「陸閘は、閉め切れなくても避難を優先する決まりにする」の節に、廃止・常時閉鎖の考え方（海岸の指針）への 1 文

### A-91 漁港施設の機能保全計画 — 点検と健全度の評価から対策の順番を決める

- 記事: `content/site/civil-practice/fishing-port-maintenance-plan/article.mdx` → `/practice/fishing-port-maintenance-plan`
- リンクを足す: coast-port-administrators — 維持管理の義務の節に、漁港施設の機能保全計画の章への 1 文
- リンクを足す: preventive-maintenance-diagnosis — アセットマネジメントの節に、漁港施設の例として 1 文
- リンクを足す: pe-fisheries/guide-sentaku-kamoku — 事業と管理の行に、実務の章への 1 文

### A-92 道路交通センサスの見方 — 交通量・大型車・混雑度を道路の計画に使う

- 記事: `content/site/civil-practice/road-traffic-census-reading/article.mdx` → `/practice/road-traffic-census-reading`
- リンクを足す: pavement-structure-repair — 「舗装計画交通量は、大型車の1車線あたりの日交通量」の節に 1 文
- リンクを足す: road-structure-standards — 「区分を決める」の節に、実績の交通量の調べ方への 1 文

## 第7波（漁港。日付は 2/12 の判定で決める。ブランチは未作成）

### A-93 漁港施設の点検 — 老朽化度の数値・点検の間隔・エプロン下の空洞

- 記事: `content/site/civil-practice/fishing-port-facility-inspection/article.mdx` → `/practice/fishing-port-facility-inspection`
- リンクを足す: preventive-maintenance-diagnosis — 「コンクリートの劣化をどう診断するか」に 1 文
- リンクを足す: fishing-port-maintenance-plan — 点検の節に 1 文（相互）

### A-94 漁港の鋼矢板の腐食 — 肉厚の測定と残り年数・防食の受け持ち

- 記事: `content/site/civil-practice/fishing-port-steel-corrosion/article.mdx` → `/practice/fishing-port-steel-corrosion`
- リンクを足す: steel-material-properties — 「腐食の仕組みと防食法の選び方」に 1 文
- リンクを足す: fishing-port-maintenance-plan — 「水中や空洞は、詳しい調査と専門家へ」に 1 文（相互）

### A-95 漁港施設の地震・津波対策 — 対象施設・設計沖波の点検・防波堤の粘り強さ

- 記事: `content/site/civil-practice/fishing-port-seismic-tsunami/article.mdx` → `/practice/fishing-port-seismic-tsunami`
- リンクを足す: seismic-design-levels — 二段階の地震動の節に 1 文
- リンクを足す: earthquake-tsunami-site-response — 津波の節に 1 文

### A-96 漁港の岸壁・エプロン・船揚場を直すときの寸法と材料 — 原因を調べてから目安と比べる

- 記事: `content/site/civil-practice/fishing-port-quay-repair-dimensions/article.mdx` → `/practice/fishing-port-quay-repair-dimensions`
- リンクを足す: coast-port-administrators — 漁港の維持管理の節に 1 文
- リンクを足す: fishing-port-facility-inspection — エプロンの節に 1 文（相互）

### A-97 漁港の業務継続と漂流物への備え — 復旧目標・協定・漂流防止柵

- 記事: `content/site/civil-practice/fishing-port-bcp/article.mdx` → `/practice/fishing-port-bcp`
- リンクを足す: regional-disaster-plan-flood-fighting — 協定の節に 1 文
- リンクを足す: coast-port-administrators — 漁港の節に 1 文

## 第8波（海岸。日付は 2/12 の判定で決める。ブランチは未作成）

### A-98 海岸堤防の点検 — 一次点検・変状ランク・健全度と修繕

- 記事: `content/site/civil-practice/coast-facility-inspection/article.mdx` → `/practice/coast-facility-inspection`
- リンクを足す: coast-port-administrators — 維持管理の節に 1 文
- リンクを足す: laws/coast-act — 維持・修繕の節に 1 文

### A-99 水門・陸閘の点検 — 管理運転・臨時点検・設備の更新

- 記事: `content/site/civil-practice/floodgate-land-lock-inspection/article.mdx` → `/practice/floodgate-land-lock-inspection`
- リンクを足す: coast-port-administrators — 操作規則の節に 1 文
- リンクを足す: floodgate-consolidation-automation — 本文に 1 文（相互）

### A-100 水門・陸閘の閉鎖の決め方 — 高潮の基準・操作時間・委託契約・解除後の開放

- 記事: `content/site/civil-practice/floodgate-land-lock-closing-operation/article.mdx` → `/practice/floodgate-land-lock-closing-operation`
- リンクを足す: coast-port-administrators — 操作規則の節に 1 文
- リンクを足す: floodgate-consolidation-automation — 操作の節に 1 文（相互）
