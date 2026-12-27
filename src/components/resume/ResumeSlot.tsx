import { adGuard } from '@/config/ad-guard';
import ResumeCard from './ResumeCard';
import { RESUME_DAYS, RESUME_KEY, RESUME_OFF_KEY } from '@/lib/resume/store';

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
  const script = `(function(){try{var L=localStorage,o=L.getItem(${JSON.stringify(RESUME_OFF_KEY)}),n=Date.now(),r=o?[]:JSON.parse(L.getItem(${JSON.stringify(RESUME_KEY)})||"[]"),c=${JSON.stringify(category ?? '')},q=${JSON.stringify(quizzes.map((x) => x.exam))};
var a=Array.isArray(r)&&r.some(function(e){return e&&typeof e.s==="string"&&(!c||e.c===c)&&e.t>n-${RESUME_DAYS}*864e5}),b=!o&&q.some(function(x){try{var z=JSON.parse(L.getItem("dnq:"+x+":quick"));return z.ids.some(function(i){return !(i in z.answers)})}catch(e){return false}});
if(a||b){var s=document.getElementById(${JSON.stringify(id)});if(s)s.hidden=false}}catch(e){}})()`.replace(/\n/g, '');
  return (
    <>
      {/* 描画前のスクリプトが hidden を外すので、最初の照合でサーバーの値と違ってよい */}
      <div id={id} hidden suppressHydrationWarning className={`${adGuard('resume')} ${className}`}>
        <ResumeCard slotId={id} category={category} quizzes={quizzes} />
      </div>
      <script dangerouslySetInnerHTML={{ __html: script }} />
    </>
  );
}
