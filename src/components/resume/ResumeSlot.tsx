import { adGuard } from '@/config/ad-guard';
import ResumeCard from './ResumeCard';
import { RESUME_DAYS, RESUME_KEY, RESUME_OFF_KEY } from '@/lib/resume/store';

/** 描画の前に枠を開ける固定の文。値は直前の枠の data-resume から読む（コードを文字列で組み立てない） */
const REVEAL = '(function(){try{'
  + 'var s=document.currentScript.previousElementSibling,d=JSON.parse(s.dataset.resume),L=localStorage,o=L.getItem(d.off),r=o?[]:JSON.parse(L.getItem(d.key)||"[]"),m=Date.now()-d.days*864e5,'
  + 'a=Array.isArray(r)&&r.some(function(e){return e&&typeof e.s==="string"&&(!d.category||e.c===d.category)&&e.t>m}),'
  + 'b=!o&&d.exams.some(function(x){try{var z=JSON.parse(L.getItem("dnq:"+x+":quick"));return z.ids.some(function(i){return !(i in z.answers)})}catch(e){return false}});'
  + 'if(a||b)s.hidden=false}catch(e){}})()';

/**
 * 「前回の続き」の置き場。記録の無い読者には何も見せない（空枠・余白なし）。
 * 記録がある端末では、直後の小さなスクリプトが描画の前に枠を開けるので、後から差し込んで下をずらすことが無い。
 * quizzes は中断した演習（3 問など）を優先して出す試験。
 */
export default function ResumeSlot({ category, quizzes, className = '' }: {
  category?: string;
  quizzes: readonly { readonly exam: string; readonly label: string; readonly href: string }[];
  className?: string;
}) {
  const id = `resume-${category ?? 'home'}`;
  const data = JSON.stringify({ off: RESUME_OFF_KEY, key: RESUME_KEY, days: RESUME_DAYS, category: category ?? '', exams: quizzes.map((x) => x.exam) });
  return (
    <>
      {/* 描画前のスクリプトが hidden を外すので、最初の照合でサーバーの値と違ってよい */}
      <div id={id} data-resume={data} hidden suppressHydrationWarning className={`${adGuard('resume')} ${className}`}>
        <ResumeCard slotId={id} category={category} quizzes={quizzes} />
      </div>
      <script dangerouslySetInnerHTML={{ __html: REVEAL }} />
    </>
  );
}
