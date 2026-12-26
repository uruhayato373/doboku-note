"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import * as gtag from "@/lib/gtag";
import { AFFILIATE_EXPERIMENT_ID, affiliateExperimentLabel } from "@/lib/affiliate-experiment.mjs";
import { BODY_LINK_CLICK_EVENT, bodyLinkOf } from "@/lib/body-link.mjs";
import { navPlacement } from "@/lib/nav-tracking.mjs";
import { createSectionReach, SECTION_REACH_EVENT } from "@/lib/section-reach.mjs";
import { NOTE_BODY_ADOPTED, noteBodyExperimentLabel } from "@/lib/note-body-experiment.mjs";
import { isSameSubjectProduct, subjectLeadLabel } from "@/lib/subject-lead-experiment.mjs";
import {
  createImpressionTracker,
  PRODUCT_CLICK_EVENT,
  PRODUCT_IMPRESSION_EVENT,
  PRODUCT_IMPRESSION_RATIO,
  productReferralOf,
  productReferralParams,
} from "@/lib/product-referral.mjs";
import { createToolCompletion, trackedTool } from "@/lib/tool-completion.mjs";

// 販売先へ出ていくリンク（productReferralOf が読めるホストだけ）。querySelectorAll の候補を絞るための粗い条件。
const PRODUCT_LINK_SELECTOR = ["note.com/", "coconala.com/", "amazon.co.jp/", "px.a8.net/", "af.moshimo.com/"]
  .map((host) => `a[href*="${host}"]`)
  .join(", ");

// 記事とASPの対応は、その時点の実リンクで記録する。現在の配置から過去分を推測しない。
function affiliateParams(root: HTMLElement) {
  const link = root instanceof HTMLAnchorElement ? root : root.querySelector<HTMLAnchorElement>("a[href]");
  const ref = link && productReferralOf(link.href);
  if (!ref || (ref.destination !== "a8" && ref.destination !== "moshimo")) return {};
  return { product_destination: ref.destination, product_id: ref.productId };
}

/** EXP-081: 本文中の note 案内の案（study / text）。案の枠（data-note-body-arm）の中の note CTA だけ。見えている案が割り当て */
// 採用側を決めたあとは比較用の計測を送らない（note_cta_click などは続く）
const noteBodyArmOf = (el: Element) => NOTE_BODY_ADOPTED ? undefined : el.closest<HTMLElement>("[data-note-body-arm]")?.dataset.noteBodyArm;

const placementOf = (el: Element) =>
  el.closest<HTMLElement>("[data-cta-placement]")?.dataset.ctaPlacement || "(unknown)";

/** DN-1437: 対象ページ（data-subject-lead-page）で割当があるときだけ、案と科目を返す。control のページも数える */
function subjectLeadOf(): { arm: string; subject: string } | null {
  const arm = document.documentElement.dataset.subjectLead;
  const subject = document.querySelector<HTMLElement>("[data-subject-lead-page]")?.dataset.subjectLeadPage;
  return arm && subject ? { arm, subject } : null;
}

function experimentContext(el: HTMLElement): { variant: string; program: string } | null {
  const owner = el.dataset.cta === "affiliate" ? el : document.querySelector<HTMLElement>(`[data-cta-experiment="${AFFILIATE_EXPERIMENT_ID}"][data-cta-variant]`);
  if (owner?.dataset.ctaExperiment !== AFFILIATE_EXPERIMENT_ID || !owner.dataset.ctaVariant) return null;
  return { variant: owner.dataset.ctaVariant, program: el.dataset.cta === "note" ? "note" : owner.dataset.ctaProgram || "(unknown)" };
}

/**
 * Analytics tracker — standalone component (does NOT wrap children).
 */
export default function AnalyticsProvider() {
  const pathname = usePathname();

  useEffect(() => {
    const lead = subjectLeadOf();
    if (lead) gtag.event({ action: "subject_lead_view", category: "subject-lead", label: subjectLeadLabel(lead.arm, lead.subject, "page") });
  }, [pathname]);

  // ページの移動（App Router のクライアント遷移）の page_view は GA4 の拡張計測が URL の変化から送る。
  // ここから送ると二重に数える（DN-1472 で実測）。

  // 収益 CTA（note 有料マガジン / アフィリエイト）・note 無料記事への送客・サイト内回遊ナビの
  // クリックを 1 つのデリゲートリスナーで計測する。各コンポーネントを client 化せず、
  // サーバー描画の <a> に data-cta="note" | "affiliate" | "note-article" | "nav" |
  // "coconala" | "standards-data"（+ data-cta-label）
  // を付けるだけで拾える設計。GA4 はイベントに pagePath を自動付与するため、
  // eventName × pagePath × label でページ別・ナビ別クリック数が取れる。
  // note（有料マガジン購入 CTA）と note-article（無料記事ナビ）は別イベントに分離し、
  // 収益ファネルの分母（note_cta_click）を無料記事クリックで汚染しない。
  // nav（内部回遊ナビ）は data-cta をコンポーネント root に付けてよい（配下リンクの
  // クリックだけを数えるため「実リンク（<a>）クリック時のみ発火」ガードを敷く。見出し等の
  // 非リンククリックは計上しない）。
  useEffect(() => {
    const ACTION: Record<string, string> = {
      note: "note_cta_click",
      affiliate: "affiliate_cta_click",
      "note-article": "note_article_click",
      nav: "internal_nav_click",
      coconala: "coconala_cta_click",
      "standards-data": "standards_data_download",
      // キャリア hub / 診断ツールで読者が悩みを選んだ遷移（2026-08-21 新設）。
      // label は need キーのみを送る（氏名・会社名・年収などは送らない）。
      "career-need": "career_need_select",
      // 実務記事・共通仕様書の章末「業務経験 → 資格」カード（2026-09-25 新設・EXP-012）。
      // label はリンク側の data-cta-label（立場: orderer / contractor / qualification-map）。
      "qualification-bridge": "qualification_bridge_click",
    };
    const CATEGORY: Record<string, string> = {
      note: "note-magazine",
      affiliate: "affiliate",
      "note-article": "note-article",
      nav: "internal-nav",
      coconala: "coconala",
      "standards-data": "standards-data",
      "career-need": "career-need",
      "qualification-bridge": "qualification-bridge",
    };
    const onClick = (e: MouseEvent) => {
      // 中クリック（新しいタブで開く）は click ではなく auxclick だけが飛ぶ。右ボタン等は数えない。
      if (e.type === "auxclick" && e.button !== 1) return;
      const start = e.target as Element | null;
      // 実リンク（<a>）のクリックのみ計上（root に data-cta を付けた nav で見出しクリックを除外）。
      // ボタンは、それ自身に data-cta="nav" を付けたもの（検索の絞り込み解除）だけ。中クリックでは動かないので数えない。
      const anchor = (start?.closest?.("a")
        ?? (e.type === "click" ? start?.closest?.('button[data-cta="nav"]') : null)) as HTMLAnchorElement | null;
      if (!anchor) return;
      const el = start?.closest?.("[data-cta]") as HTMLElement | null;
      const kind = el?.dataset.cta;
      if (!el || !kind) {
        // どの面にも属さない記事本文のサイト内リンク（DN-1476）。internal_nav_click に混ぜると回遊の実験の前後比較が崩れるので分ける。
        const link = bodyLinkOf(anchor, window.location);
        if (link) gtag.event({ action: BODY_LINK_CLICK_EVENT, category: "body-link", label: link.path, params: { cta_placement: link.placement } });
        return;
      }
      const action = ACTION[kind];
      const category = CATEGORY[kind];
      if (!action || !category) return;
      gtag.event({
        action,
        category,
        // リンク自身の data-cta-label を優先（root に面全体のラベル、各リンクに分岐のラベルを持つ
        // qualification-bridge 用。リンクにラベルが無い既存の面は従来どおり root → href）。
        label: anchor.dataset.ctaLabel || el.dataset.ctaLabel || anchor.getAttribute("href") || "(unknown)",
        params: {
          // 回遊カードは、写真サムネイルか OGP の縮小かをカード（<a data-thumb>）が持つ（DN-1040）。配置名は表示と同じ navPlacement
          ...(kind === "affiliate" ? affiliateParams(anchor) : {}),
          cta_placement: kind === "nav" ? navPlacement(el.dataset.ctaPlacement, anchor.dataset.thumb) : el.dataset.ctaPlacement || "(unknown)",
        },
      });
      const lead = kind === "note" || kind === "nav" ? subjectLeadOf() : null;
      const productId = (anchor.dataset.ctaLabel || el.dataset.ctaLabel || "").split(":")[0];
      if (lead && (kind === "nav" || isSameSubjectProduct(lead.subject, productId))) gtag.event({
        action: kind === "note" ? "subject_lead_product_click" : "subject_lead_nav_click",
        category: "subject-lead",
        label: subjectLeadLabel(lead.arm, lead.subject, kind === "note" ? productId : "nav"),
      });
      const arm = kind === "note" ? noteBodyArmOf(el) : undefined;
      if (arm) gtag.event({
        action: "note_body_experiment_click",
        category: "note-body-experiment",
        label: noteBodyExperimentLabel(arm, el.dataset.ctaPlacement || "(unknown)", anchor.dataset.ctaLabel || el.dataset.ctaLabel || "(unknown)"),
        params: { cta_placement: el.dataset.ctaPlacement || "(unknown)" },
      });
      const experiment = ["affiliate", "note"].includes(kind) ? experimentContext(el) : null;
      if (experiment) gtag.event({
        action: kind === "note" ? "note_experiment_click" : "affiliate_experiment_click",
        category: "affiliate-design-experiment",
        label: affiliateExperimentLabel(experiment.variant, experiment.program, el.dataset.ctaPlacement || "(unknown)"),
        params: { cta_placement: el.dataset.ctaPlacement || "(unknown)" },
      });
    };
    // capture フェーズ: 子要素が stopPropagation しても確実に拾う。
    // auxclick: PC で中クリックして開いたリンクは click が飛ばず GA4 に残らない。2026-10-05 のビルドジョブ成果は
    // A8 にクリックがあるのに GA4 では 0 件で、その取りこぼし経路の 1 つ（measurement-incidents.md 2026-10-07）。
    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("auxclick", onClick, { capture: true });
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("auxclick", onClick, { capture: true });
    };
  }, []);

  // 過去問ページの「解答・解説」（MDX の素の <details>）を開いた回数（2026-10-02 新設）。
  // 解説がどれだけ読まれているか＝解説を有料側へ移した場合に影響する読者数を測る。
  // label＝ページ slug（URL 末尾）、cta_placement＝直前の H2（問題番号 Ⅲ-1 等）。同じ要素はページ滞在中 1 回だけ。
  useEffect(() => {
    const sent = new WeakSet<Element>();
    const onToggle = (e: Event) => {
      const details = e.target as HTMLDetailsElement | null;
      if (!(details instanceof HTMLDetailsElement) || !details.open || sent.has(details)) return;
      const summary = details.querySelector(":scope > summary")?.textContent?.trim();
      if (summary !== "解答・解説") return;
      sent.add(details);
      let heading: Element | null = details.previousElementSibling;
      while (heading && heading.tagName !== "H2") heading = heading.previousElementSibling;
      gtag.event({
        action: "answer_reveal",
        category: "past-exam",
        label: pathname.split("/").filter(Boolean).pop() || "(unknown)",
        params: {
          cta_placement: heading?.textContent?.replace(/#$/, "").trim() || "(unknown)",
        },
      });
    };
    // toggle はバブリングしないため capture で拾う。
    document.addEventListener("toggle", onToggle, { capture: true });
    return () => document.removeEventListener("toggle", onToggle, { capture: true });
  }, [pathname]);

  // 無料ツール: 使い始めと、結果まで進んだことを 1 閲覧につき 1 回ずつ数える。入力値と結果は送らない（tool-completion.mjs）
  useEffect(() => {
    const tool = trackedTool(pathname);
    if (!tool) return;
    const completion = createToolCompletion({
      read: () => [...document.querySelectorAll("main [data-tool-result]")].map((el) => el.textContent),
      send: (action) => gtag.event({ action, category: "tool", label: tool }),
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id: number) => window.clearTimeout(id),
    });
    const onInput = (e: Event) => {
      if ((e.target as Element).closest?.(e.type === "click" ? "main button" : "main")) completion.touch();
    };
    for (const type of ["input", "change", "click"]) document.addEventListener(type, onInput);
    return () => {
      for (const type of ["input", "change", "click"]) document.removeEventListener(type, onInput);
      completion.dispose();
    };
  }, [pathname]);

  // 記事の節の到達: いちばん深く画面に入った H2 の順番と総数（例 3/8）を、ページを離れる時に 1 閲覧 1 回だけ送る。
  // 本文・見出しの文字は送らない。サイト内の移動では URL が次のページに変わっているので、読んでいたページを page_location で指定する。
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const headings: Element[] = [...document.querySelectorAll("article .prose-blog h2")];
    if (headings.length === 0) return;
    const page = window.location.origin + window.location.pathname;
    const reach = createSectionReach({
      total: headings.length,
      send: (label: string) => gtag.event({
        action: SECTION_REACH_EVENT,
        category: "article-section",
        label,
        params: { page_location: page, transport_type: "beacon" },
      }),
    });
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) reach.see(headings.indexOf(entry.target));
    });
    headings.forEach((heading) => observer.observe(heading));
    window.addEventListener("pagehide", reach.flush);
    return () => {
      window.removeEventListener("pagehide", reach.flush);
      observer.disconnect();
      reach.flush();
    };
  }, [pathname]);

  // CTA の50%以上が見えた時点を計測。アフィリの意匠実験（EXP-043）は案でカードの高さが違うため、
  // 案ごとの見出し領域（B は見出し、C はバナー）を観測する。案の確定前の SSR 表示は数えない。
  // visible impression として送る。配置ごとのクリック数をページ訪問数で割るのではなく、
  // 実際に見えた回数を分母にして CTR を比較する。同じ要素はページ滞在中 1 回だけ。
  // A8 の 1px ピクセル（ページ読込ベース）とは役割を分ける。
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    const IMPRESSION: Record<string, { action: string; category: string }> = {
      note: { action: "note_cta_impression", category: "note-magazine" },
      affiliate: { action: "affiliate_cta_impression", category: "affiliate" },
      // ココナラ（A8 経由の自社出品）もクリック率の分母を配置別に取る（2026-09-25〜）。
      coconala: { action: "coconala_cta_impression", category: "coconala" },
      // 業務経験 → 資格カード。クリック率の分母（表示回数）を面別に取る（EXP-012）。
      "qualification-bridge": { action: "qualification_bridge_impression", category: "qualification-bridge" },
    };

    const observed = new WeakSet<Element>();
    const sent = new WeakSet<Element>();
    const owners = new WeakMap<Element, HTMLElement>();
    let assignmentSent = false;
    // 本文内の最初の対象カードを見てから本文末に達したか。1記事閲覧につき各1回。
    let readingObserver: IntersectionObserver | undefined;
    function observeReading(el: HTMLElement, arm: string) {
      if (readingObserver) return;
      const end = el.closest("article")?.querySelector("[data-note-reading-end]");
      if (!end) return;
      const label = noteBodyExperimentLabel(arm, el.dataset.ctaPlacement, "reading");
      const category = "note-body-experiment";
      gtag.event({ action: "note_body_experiment_view", label, category });
      readingObserver = new IntersectionObserver((entries, tracker) => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        tracker.disconnect();
        gtag.event({ action: "note_body_experiment_end", label, category });
      });
      readingObserver.observe(end);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
          const el = owners.get(entry.target) ?? entry.target as HTMLElement;
          if (sent.has(el)) continue;
          const kind = el.dataset.cta;
          const event = kind ? IMPRESSION[kind] : undefined;
          if (!event) continue;
          sent.add(el);
          observer.unobserve(entry.target);
          gtag.event({
            action: event.action,
            category: event.category,
            label: el.dataset.ctaLabel || "(unknown)",
            params: {
              ...(kind === "affiliate" ? affiliateParams(el) : {}),
              cta_placement: el.dataset.ctaPlacement || "(unknown)",
            },
          });
          const arm = kind === "note" ? noteBodyArmOf(el) : undefined;
          if (arm) observeReading(el, arm);
          if (arm) gtag.event({
            action: "note_body_experiment_impression",
            category: "note-body-experiment",
            label: noteBodyExperimentLabel(arm, el.dataset.ctaPlacement || "(unknown)", el.dataset.ctaLabel || "(unknown)"),
            params: { cta_placement: el.dataset.ctaPlacement || "(unknown)" },
          });
          const experiment = ["affiliate", "note"].includes(kind || "") ? experimentContext(el) : null;
          if (experiment) gtag.event({
            action: kind === "note" ? "note_experiment_impression" : "affiliate_experiment_impression",
            category: "affiliate-design-experiment",
            label: affiliateExperimentLabel(experiment.variant, experiment.program, el.dataset.ctaPlacement || "(unknown)"),
            params: { cta_placement: el.dataset.ctaPlacement || "(unknown)" },
          });
        }
      },
      { threshold: 0.5 },
    );

    const observeRevenueCtas = () => {
      const assigned = document.querySelector<HTMLElement>(`[data-cta-experiment="${AFFILIATE_EXPERIMENT_ID}"][data-cta-variant]`);
      if (assigned && !assignmentSent) {
        assignmentSent = true;
        gtag.event({ action: "affiliate_experiment_page_view", category: "affiliate-design-experiment", label: affiliateExperimentLabel(assigned.dataset.ctaVariant!, "page", "all") });
      }
      document.querySelectorAll('[data-cta="note"], [data-cta="affiliate"], [data-cta="coconala"], [data-cta="qualification-bridge"]').forEach((el) => {
        if (observed.has(el)) return;
        const root = el as HTMLElement;
        if (root.dataset.ctaExperiment && !root.dataset.ctaVariant) return;
        if (root.dataset.cta === "note" && !assigned && document.querySelector('[data-cta-experiment]')) return;
        observed.add(el);
        const target = el.querySelector('[data-cta-exposure="heading"]') ?? el;
        owners.set(target, root);
        observer.observe(target);
      });
    };

    // 回遊カードの表示回数（DN-1040）。nav の面は縦に長く 50% 見えないことが多いので、面ではなくサムネイルのある
    // カード（<a data-thumb>）を 1 枚ずつ見て、50% 見えたら 1 回送る。label は面（data-cta-label）、placement は
    // thumb-photo / thumb-ogp。internal_nav_click の同じ label × placement と割って、写真と OGP のクリック率を比べる。
    const navSent = new WeakSet<Element>();
    const navObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
          const card = entry.target as HTMLElement;
          // サムネイルのある面はカード単位だけを送る（遅延追加もここで再確認）。
          if (card.matches('[data-cta="nav"]') && card.querySelector('a[data-thumb]')) continue;
          if (navSent.has(card)) continue;
          navSent.add(card);
          navObserver.unobserve(card);
          const root = card.closest<HTMLElement>('[data-cta="nav"]');
          gtag.event({
            action: "internal_nav_impression",
            category: "internal-nav",
            label: root?.dataset.ctaLabel || "(unknown)",
            params: { cta_placement: navPlacement(root?.dataset.ctaPlacement, card.dataset.thumb) },
          });
        }
      },
      { threshold: 0.5 },
    );
    const observeNavCards = () => {
      document.querySelectorAll('[data-cta="nav"] a[data-thumb]').forEach((card) => {
        if (observed.has(card)) return;
        observed.add(card);
        navObserver.observe(card);
      });
    };

    const observeTextNav = () => {
      document.querySelectorAll('[data-cta="nav"]').forEach((surface) => {
        if (surface.querySelector('a[data-thumb]') || observed.has(surface)) return;
        observed.add(surface);
        navObserver.observe(surface);
      });
    };
    const observeAll = () => { observeRevenueCtas(); observeNavCards(); observeTextNav(); };
    observeAll();
    const mutationObserver = new MutationObserver(observeAll);
    mutationObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-cta-variant"] });

    return () => {
      mutationObserver.disconnect();
      observer.disconnect();
      navObserver.disconnect();
      readingObserver?.disconnect();
    };
  }, [pathname]);

  // 商品への送客（DN-0947）。販売先（note / ココナラ / Amazon / A8 / もしも）へ出ていくリンクを、data-cta の有無に
  // かかわらず href から拾い、販売先・販売先での商品 ID・置き場所（cta_placement）で送る。上の note_cta_click などは
  // 時系列を切らないため並行して送る（同じクリックが 2 イベントに出るので足し合わせない）。
  // 表示はリンクの 50% 以上が 1 秒続けて見えたとき（背面のタブでは数えない）、同じリンクはページ滞在中 1 回だけ。product_click はキーイベント
  // （config/ga4-admin-desired-state.json）。注文は GA4 では取らず、販売台帳（npm run product-sales）が同じ ID で突き合わせる。
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const anchor = (e.target as Element | null)?.closest?.("a") as HTMLAnchorElement | null;
      const referral = anchor ? productReferralOf(anchor.href) : null;
      if (!anchor || !referral) return;
      gtag.event({
        action: PRODUCT_CLICK_EVENT,
        category: "product-referral",
        label: `${referral.destination}:${referral.productId}`,
        params: productReferralParams(referral, placementOf(anchor)),
      });
    };
    document.addEventListener("click", onClick, { capture: true });
    document.addEventListener("auxclick", onClick, { capture: true });
    if (typeof IntersectionObserver === "undefined") {
      return () => {
        document.removeEventListener("click", onClick, { capture: true });
        document.removeEventListener("auxclick", onClick, { capture: true });
      };
    }

    const observed = new WeakSet<Element>();
    const tracker = createImpressionTracker<HTMLAnchorElement>({
      onImpression: (anchor) => {
        observer.unobserve(anchor);
        const referral = productReferralOf(anchor.href);
        if (!referral) return;
        gtag.event({
          action: PRODUCT_IMPRESSION_EVENT,
          category: "product-referral",
          label: `${referral.destination}:${referral.productId}`,
          params: productReferralParams(referral, placementOf(anchor)),
        });
      },
      isHidden: () => document.visibilityState === "hidden",
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id: number) => window.clearTimeout(id),
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          tracker.update(entry.target as HTMLAnchorElement, entry.isIntersecting ? entry.intersectionRatio : 0);
        }
      },
      { threshold: PRODUCT_IMPRESSION_RATIO },
    );
    const onVisibility = () => tracker.visibilityChange();
    document.addEventListener("visibilitychange", onVisibility);
    const observeProductLinks = () => {
      document.querySelectorAll<HTMLAnchorElement>(PRODUCT_LINK_SELECTOR).forEach((anchor) => {
        if (observed.has(anchor) || !productReferralOf(anchor.href)) return;
        observed.add(anchor);
        observer.observe(anchor);
      });
    };
    observeProductLinks();
    const mutationObserver = new MutationObserver(observeProductLinks);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("auxclick", onClick, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      mutationObserver.disconnect();
      observer.disconnect();
      tracker.dispose();
    };
  }, [pathname]);

  return null;
}
