"use client";

import { useState } from "react";
import { TOOL_INPUT, TOOL_LABEL, ToolField, ToolLayout, ToolNotice, ToolPanel, ToolResultValue, ToolSources } from '@/components/tools/ToolParts';
import { STAFF_CLASSES, staffValue, z1Score, promotion, sanitizeCount, Z1_MAX } from '@/lib/keishin-gijutsusha-score.mjs';

/**
 * 経審の技術職員数値 計算ツール（クライアント）。
 * 計算は src/lib/keishin-gijutsusha-score.mjs の純関数。持ち点・換算表の出典は同ファイル冒頭と、下の「数値の根拠」に書く（確認日 2026-12-18）。
 * 評点 Z1 までを出す。Z2（元請完成工事高）・X・Y・W は入力が別に要るため扱わず、結果は「目安」と明記する。
 */

type Counts = Record<string, string>;

const SCENARIOS = [
  { to: "first", title: "2級の 1 人が 1級技術者になったとき", hint: "1級に合格し、監理技術者資格者証・講習はまだの場合（5点）" },
  { to: "kanri", title: "2級の 1 人が 1級監理受講者になったとき", hint: "1級合格に加え、監理技術者資格者証の交付と講習の受講まで済んだ場合（6点）" },
] as const;

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());

export default function KeishinGijutsushaClient({ related }: { related?: React.ReactNode }) {
  const [counts, setCounts] = useState<Counts>({ kanri: "1", first: "1", assistant: "0", skilled: "0", second: "4", other: "2" });

  const clean = Object.fromEntries(STAFF_CLASSES.map((c) => [c.key, sanitizeCount(counts[c.key])]));
  const value = staffValue(clean);
  const z1 = z1Score(value);
  const atMax = z1 >= Z1_MAX;
  const hasSecond = (clean.second ?? 0) >= 1;

  return (
    <ToolLayout>
      <ToolPanel>
        <p className={`${TOOL_LABEL} mb-3`}>業種ごとの人数（審査基準日に在籍し、その業種で数える人）</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {STAFF_CLASSES.map((c) => (
            <ToolField
              key={c.key}
              id={`keishin-${c.key}`}
              label={`${c.label}（${c.points}点）`}
              note={<p className="mt-1 text-xs leading-5 text-(--ink-muted)">{c.note}</p>}
            >
              <input
                id={`keishin-${c.key}`}
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={counts[c.key] ?? ""}
                onChange={(e) => setCounts((v) => ({ ...v, [c.key]: e.target.value }))}
                className={TOOL_INPUT}
              />
            </ToolField>
          ))}
        </div>
        <p className="mt-4 text-xs leading-5 text-(--ink-muted)">
          1 人は最大 2 業種まで数えられます。2 業種に数える人は、業種ごとにこの計算を行ってください。
        </p>
      </ToolPanel>

      <ToolPanel spaced>
        <div className="grid gap-4 sm:grid-cols-2">
          <ToolResultValue label="技術職員数値" size="xl">{value.toLocaleString()}</ToolResultValue>
          <ToolResultValue label="評点 Z1（技術職員数の評点）" size="xl">{z1.toLocaleString()}</ToolResultValue>
        </div>
        {atMax && (
          <p className="mt-3 text-sm text-(--ink-body)">技術職員数値が 15,500 以上で、Z1 は上限の {Z1_MAX.toLocaleString()} 点です。</p>
        )}
        <p className="mt-3 text-sm leading-6 text-(--ink-body)">
          Z1 は、総合評定値 P の中の技術力 Z に <strong className="text-(--ink)">0.8 の重み</strong>で入り（Z = 0.8×Z1 + 0.2×Z2）、Z は P に 0.25 の重みで入ります。元請完成工事高の評点 Z2 が同じなら、Z1 が 100 点動くと P は約 20 点動きます。
        </p>
      </ToolPanel>

      <ToolPanel spaced>
        <p className={`${TOOL_LABEL} mb-3`}>社員が資格を取ると、数値はいくつ増えるか</p>
        {hasSecond ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {SCENARIOS.map((s) => {
              const p = promotion(clean, "second", s.to);
              if (!p) return null;
              return (
                <div key={s.to} className="rounded-card-content bg-(--accent-fill) p-4">
                  <p className="font-bold text-(--ink)">{s.title}</p>
                  <p className="mt-1 text-xs leading-5 text-(--ink-muted)">{s.hint}</p>
                  <dl className="mt-3 space-y-1 text-sm text-(--ink-body)">
                    <div className="flex justify-between gap-3"><dt>技術職員数値</dt><dd className="tabular-nums font-bold text-(--ink)">{p.valueBefore.toLocaleString()} → {p.valueAfter.toLocaleString()}（{signed(p.deltaValue)}）</dd></div>
                    <div className="flex justify-between gap-3"><dt>評点 Z1</dt><dd className="tabular-nums font-bold text-(--ink)">{p.z1Before.toLocaleString()} → {p.z1After.toLocaleString()}（{signed(p.deltaZ1)}）</dd></div>
                    <div className="flex justify-between gap-3"><dt>P への目安（Z2 が同じとき）</dt><dd className="tabular-nums font-bold text-(--ink)">約 {signed(Math.round(p.deltaP))}</dd></div>
                  </dl>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-(--ink-body)">「2級技術者」に 1 人以上を入れると、1級を取ったときの差を表示します。</p>
        )}
        <ToolNotice className="mt-4">
          この計算は<strong className="text-(--ink)">目安</strong>です。実際の点数は、技術職員名簿の資格区分、審査基準日、6か月を超える常時雇用などを審査機関が確認して決まります。合格や受注を約束するものではありません。
        </ToolNotice>
      </ToolPanel>

      <ToolSources title="数値の根拠（国土交通省・2026-12-18 確認）">
        <li>
          <strong className="text-(--ink)">区分と持ち点・数え方</strong>: 1級監理受講者 6点、1級技術者 5点、監理技術者補佐 4点、基幹技能者等 3点、2級技術者 2点、その他の技術者 1点を人数ぶん足したものが技術職員数値です。1 人が技術職員として申請できる業種は 2 までです。
          <a className="underline underline-offset-2 text-(--accent)" href="https://www.mlit.go.jp/tochi_fudousan_kensetsugyo/const/content/001982607.pdf" target="_blank" rel="noopener noreferrer"> 経営事項審査の事務取扱いについて（令和8年7月1日適用・全文）第2の2(1)</a>
        </li>
        <li>
          <strong className="text-(--ink)">数値から評点 Z1 への換算</strong>: 技術職員数値 15,500 以上で 2,335 点、それ未満は段ごとの式で計算し小数点以下を切り捨てます。
          <a className="underline underline-offset-2 text-(--accent)" href="https://www.mlit.go.jp/page/content/002008531.pdf" target="_blank" rel="noopener noreferrer"> 総合点数の算定要領 別表2（令和8年6月23日改正）</a>
        </li>
        <li>
          <strong className="text-(--ink)">Z と P の式</strong>: Z = 0.8×Z1 + 0.2×Z2、P = 0.25×X1 + 0.15×X2 + 0.20×Y + 0.25×Z + 0.15×W。令和8年7月の改正は主に W（社会性等）で、技術職員の持ち点と換算は変わっていません。
          <a className="underline underline-offset-2 text-(--accent)" href="https://www.mlit.go.jp/tochi_fudousan_kensetsugyo/const/content/001982604.pdf" target="_blank" rel="noopener noreferrer"> 経営事項審査の主な改正事項</a>
        </li>
        <li className="text-(--ink-muted)">
          ※ このツールは Z1 までを計算します。Z2（元請完成工事高）、X・Y・W は含みません。点数は改正で変わることがあるため、申請の前に最新の手引きで確認してください。
        </li>
      </ToolSources>

      {related}
    </ToolLayout>
  );
}
