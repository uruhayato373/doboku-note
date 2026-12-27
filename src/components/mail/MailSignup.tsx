"use client";

import { adGuard } from '@/config/ad-guard';
import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button/Button";
import MetaCard from "@/components/ui/MetaCard/MetaCard";
import { MAIL_SIGNUP_URL } from "@/config/mail-signup.mjs";
import {
  isSignupAvailable,
  MAIL_SIGNUP_SEND,
  submitSignup,
  type SignupErrors,
  type SignupSend,
} from "@/lib/mail/signup";

/**
 * メール登録の画面（試作・演習の結果画面に置くが、今は無効）。受け口の URL が空か送信が未接続なら何も出さない。
 * 有効にするには src/config/mail-signup.mjs の URL と src/lib/mail/signup.ts の MAIL_SIGNUP_SEND の両方を入れる（DN-0632）。
 */
export default function MailSignup({
  send = MAIL_SIGNUP_SEND,
  url = MAIL_SIGNUP_URL,
  className = "",
}: {
  send?: SignupSend | null;
  url?: string;
  className?: string;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<SignupErrors>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  if (!isSignupAvailable(url, send)) return null;
  const deliver = send;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    setErrors({});
    const result = await submitSignup({ email, consent }, url, deliver);
    if (result.status === "invalid") {
      setErrors(result.errors);
      setStatus("idle");
      return;
    }
    setStatus(result.status);
  }

  return (
    <MetaCard title="試験の情報をメールで受け取る" serifTitle className={className}>
      {status === "sent" ? (
        <p role="status" className="mt-3 text-sm leading-7 text-(--ink-body)">
          確認メールを送りました。メールのボタンを押すと登録が完了します。
        </p>
      ) : (
        <form className={adGuard("mail")} noValidate onSubmit={onSubmit}>
          <label htmlFor={`${id}-email`} className="block text-sm font-bold text-(--ink)">
            メールアドレス
          </label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? `${id}-email-error` : undefined}
            className="focus-ring mt-1 w-full rounded-card-content border border-(--rule) bg-(--paper) px-3 py-2 text-base text-(--ink)"
          />
          {errors.email && (
            <p id={`${id}-email-error`} role="alert" className="mt-1 text-sm text-(--color-danger)">
              {errors.email}
            </p>
          )}
          <label className="mt-4 flex items-start gap-2 text-sm leading-6 text-(--ink-body)">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? `${id}-consent-error` : undefined}
              className="focus-ring mt-1"
            />
            <span>試験の情報・登録特典・教材のご案内を doboku-note からメールで受け取ることに同意します。</span>
          </label>
          {errors.consent && (
            <p id={`${id}-consent-error`} role="alert" className="mt-1 text-sm text-(--color-danger)">
              {errors.consent}
            </p>
          )}
          {status === "failed" && (
            <p role="alert" className="mt-3 text-sm text-(--color-danger)">
              送信できませんでした。通信の状態を確かめて、もう一度お試しください。
            </p>
          )}
          <Button type="submit" size="md" block disabled={status === "sending"} className="mt-4">
            {status === "sending" ? "送信中…" : "登録する"}
          </Button>
        </form>
      )}
      <p className="mt-4 text-px-12 leading-6 text-(--ink-muted)">
        送信者: doboku-note。配信は毎回のメール末尾のリンクから停止できます。
        <Link href="/privacy#mail" className="underline">
          個人情報の扱い
        </Link>
      </p>
    </MetaCard>
  );
}
