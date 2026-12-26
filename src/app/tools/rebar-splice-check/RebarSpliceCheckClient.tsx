"use client";

import { useState } from "react";
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolPanel, ToolNotice, ToolSources } from '@/components/tools/ToolParts';
import { MANUAL_GAS_WELD_MAX_DIFF_MM, judgeGasWeld } from '@/lib/rebar-splice-check.mjs';
import { toNonNegative } from '@/lib/tool-input.mjs';

/**
 * 鉄筋継手 判定ツール（クライアント）。
 *
 * ①千鳥配置のずらし量＝継手長さ+25d（B6記事で検証済み）
 * ②ガス圧接部のふくらみ検査＝JIS Z 3120の判定基準（径1.4d以上・長さ1.1d以上・
 *   ずれ1/4以下・偏心1/5以下・折れ曲がり2°以下・片ふくらみ1/5以下）に実測値を
 *   照らして項目別に判定する。
 * 原本の重ね継手長さ係数表（45d〜50d等）は建築系の告示由来の疑いがありB6記事の
 * 一次資料照合結果と整合しないため採用せず、継手長さは設計図書の値を利用者が
 * 入力する設計にしている。
 */

const STAGGER_MULTIPLIER = 25; // 千鳥配置：継手長さ+25d（d=鉄筋径）
const VERDICTS = {
  pass: { text: '全項目 合格', tone: 'border-(--color-positive) text-(--color-positive)' },
  fail: { text: '1項目以上が基準を満たしていません', tone: 'border-(--color-danger) text-(--color-danger)' },
  rejected: { text: '不適合（径の差により手動ガス圧接は認められません）', tone: 'border-(--color-danger) text-(--color-danger)' },
  incomplete: { text: '未判定（鉄筋径と実測値をすべて入力してください）', tone: 'border-(--rule) text-(--ink-muted)' },
} as const;

export default function RebarSpliceCheckClient({ related }: { related?: React.ReactNode }) {
  // ① ずらし量
  const [diameter, setDiameter] = useState("22");
  const [spliceLength, setSpliceLength] = useState("880");

  // ② ガス圧接検査
  const [gasDiameter, setGasDiameter] = useState("22");
  const [otherDiameter, setOtherDiameter] = useState("22");
  const [bulgeDiameter, setBulgeDiameter] = useState("33");
  const [bulgeLength, setBulgeLength] = useState("26");
  const [offset, setOffset] = useState("3");
  const [eccentricity, setEccentricity] = useState("2");
  const [bendAngle, setBendAngle] = useState("1");
  const [oneSideBulge, setOneSideBulge] = useState("3");

  const d = toNonNegative(diameter);
  const sl = toNonNegative(spliceLength);
  const staggerDistance = d !== null && sl !== null ? sl + STAGGER_MULTIPLIER * d : null;

  const { rows, diffRejected, verdict } = judgeGasWeld({
    diameter: gasDiameter,
    otherDiameter,
    measured: { bulgeDiameter, bulgeLength, offset, eccentricity, bendAngle, oneSideBulge },
  });
  const { text: verdictText, tone: verdictTone } = VERDICTS[verdict];

  return (
    <ToolLayout>
      {/* ① ずらし量 */}
      <ToolPanel>
        <div className="font-bold text-(--ink) mb-4">① 千鳥配置のずらし量</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="diameter" className={`${TOOL_LABEL} mb-2`}>
              鉄筋径 d（mm）
            </label>
            <input
              id="diameter"
              type="number"
              inputMode="decimal"
              step="1"
              value={diameter}
              onChange={(e) => setDiameter(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="splice-length" className={`${TOOL_LABEL} mb-2`}>
              継手の長さ（mm・設計図書の値）
            </label>
            <input
              id="splice-length"
              type="number"
              inputMode="decimal"
              step="1"
              value={spliceLength}
              onChange={(e) => setSpliceLength(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
        </div>
        <div className="mt-5 rounded-card-content bg-(--accent-fill) p-4 flex items-baseline justify-between">
          <span className="text-sm text-(--ink-body)">
            隣り合う継手間の必要距離（継手の長さ + {STAGGER_MULTIPLIER}d）
          </span>
          <span className="font-serif font-black text-px-24 text-(--ink) tabular-nums">
            {staggerDistance !== null ? `${staggerDistance.toFixed(0)} mm` : "—"}
          </span>
        </div>
      </ToolPanel>

      {/* ② ガス圧接ふくらみ検査 */}
      <ToolPanel spaced>
        <div className="font-bold text-(--ink) mb-4">② ガス圧接部の検査（JIS Z 3120）</div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="gas-diameter" className={`${TOOL_LABEL} mb-2`}>
              鉄筋径 d（mm）
            </label>
            <input
              id="gas-diameter"
              type="number"
              inputMode="decimal"
              step="1"
              value={gasDiameter}
              onChange={(e) => setGasDiameter(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="other-diameter" className={`${TOOL_LABEL} mb-2`}>
              相手側の鉄筋径（mm）
            </label>
            <input
              id="other-diameter"
              type="number"
              inputMode="decimal"
              step="1"
              value={otherDiameter}
              onChange={(e) => setOtherDiameter(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
        </div>

        <p className="mt-3 text-sm leading-6 text-(--ink-body)">
          径が違うときは細い方の径で基準を出します。SD490 を含む継手は対象外です（直径 1.5倍以上・長さ 1.2倍以上と基準が厳しくなります）。
        </p>

        {diffRejected && (
          <ToolNotice tone="danger" className="mt-3">
            径の差が{MANUAL_GAS_WELD_MAX_DIFF_MM}mmを超えています。D41とD51の組合せを除き、手動ガス圧接そのものが認められません。
          </ToolNotice>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="bulge-diameter" className={`${TOOL_LABEL} mb-2`}>
              ふくらみ直径 実測（mm）
            </label>
            <input
              id="bulge-diameter"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={bulgeDiameter}
              onChange={(e) => setBulgeDiameter(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="bulge-length" className={`${TOOL_LABEL} mb-2`}>
              ふくらみ長さ 実測（mm）
            </label>
            <input
              id="bulge-length"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={bulgeLength}
              onChange={(e) => setBulgeLength(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="offset" className={`${TOOL_LABEL} mb-2`}>
              圧接面のずれ 実測（mm）
            </label>
            <input
              id="offset"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={offset}
              onChange={(e) => setOffset(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="eccentricity" className={`${TOOL_LABEL} mb-2`}>
              中心軸偏心量 実測（mm）
            </label>
            <input
              id="eccentricity"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={eccentricity}
              onChange={(e) => setEccentricity(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="bend-angle" className={`${TOOL_LABEL} mb-2`}>
              折れ曲がり 実測（度）
            </label>
            <input
              id="bend-angle"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={bendAngle}
              onChange={(e) => setBendAngle(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
          <div>
            <label htmlFor="one-side-bulge" className={`${TOOL_LABEL} mb-2`}>
              片ふくらみ 実測（mm）
            </label>
            <input
              id="one-side-bulge"
              type="number"
              inputMode="decimal"
              step="0.1"
              value={oneSideBulge}
              onChange={(e) => setOneSideBulge(e.target.value)}
              className={TOOL_INPUT}
            />
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-(--rule)">
                <th className="py-2 pr-3 text-left font-bold text-(--ink)">項目</th>
                <th className="py-2 px-3 text-left font-bold text-(--ink) whitespace-nowrap">
                  基準
                </th>
                <th className="py-2 pl-3 text-right font-bold text-(--ink) whitespace-nowrap">
                  判定
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-(--rule-soft) last:border-0">
                  <td className="py-2 pr-3 text-(--ink-body)">{r.label}</td>
                  <td className="py-2 px-3 text-(--ink-muted) whitespace-nowrap">{r.criterion}</td>
                  <td data-tool-result className="py-2 pl-3 text-right whitespace-nowrap">
                    {r.pass === null ? (
                      <span className="text-(--ink-muted)">—</span>
                    ) : r.pass ? (
                      <span className="font-bold text-(--color-positive)">合格</span>
                    ) : (
                      <span className="font-bold text-(--color-danger)">不合格</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          className={`mt-4 rounded-card-content border-l-4 p-4 text-center font-bold ${verdictTone}`}
          style={{ background: "var(--bg)" }}
        >
          {verdictText}
        </div>
      </ToolPanel>

      {/* 根拠 */}
      <ToolSources>
          <li>
            <strong className="text-(--ink)">千鳥配置のずらし量</strong>は、隣り合う継手同士の間隔を継手の長さに鉄筋直径の25倍を加えた長さ以上とする考え方です。継手の長さそのものは設計図書で決まるため、本ツールでは入力値として扱います。
          </li>
          <li>
            <strong className="text-(--ink)">ガス圧接部の判定基準</strong>はJIS Z 3120。ふくらみの直径は鉄筋径の1.4倍以上・長さは1.1倍以上、圧接面のずれは1/4以下、中心軸の偏心量は1/5以下、折れ曲がりは2°以下、片ふくらみは1/5以下です。
          </li>
          <li>
            <strong className="text-(--ink)">径差{MANUAL_GAS_WELD_MAX_DIFF_MM}mm超の手動ガス圧接禁止</strong>は、D41とD51の組合せを除いて適用されます。作業は鉄筋のガス圧接技術検定（JIS Z 3881）の有資格者に限られます。
          </li>
          <li className="text-(--ink-muted)">
            ※ 本ツールは入力値をJIS Z 3120の基準と照らすだけで、外観検査・引張試験そのものを代替しません。外観検査は全数、引張試験は1日1組の作業班が完了した箇所を1ロットとして抜き取るのが基本です。
          </li>
      </ToolSources>

      {related}
    </ToolLayout>
  );
}
