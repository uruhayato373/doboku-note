// メール登録の入力の確かめと送信。アドレスは送信の関数へ渡すだけで、保存・計測・ログに出さない。

export type SignupInput = { email: string; consent: boolean };
export type SignupErrors = { email?: string; consent?: string };
export type SignupResult = { status: "invalid"; errors: SignupErrors } | { status: "sent" } | { status: "failed" };
export type SignupSend = (input: { email: string; url: string }) => Promise<void>;

/** 配信サービスへの送信。未接続の間は null（URL を入れても画面は出ない） */
export const MAIL_SIGNUP_SEND: SignupSend | null = null;

/** https の受け口と送信の実装がそろったときだけ出す（片方だけでは壊れた入口になる） */
export function isSignupAvailable(url: string, send: SignupSend | null): send is SignupSend {
  return send !== null && /^https:\/\/[^\s/]+\.[^\s]+$/.test(url);
}

function validateSignup({ email, consent }: SignupInput): SignupErrors {
  const errors: SignupErrors = {};
  const value = email.trim();
  if (!value) errors.email = "メールアドレスを入力してください。";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors.email = "メールアドレスの形式を確かめてください。";
  if (!consent) errors.consent = "受け取りには同意のチェックが必要です。";
  return errors;
}

export async function submitSignup(input: SignupInput, url: string, send: SignupSend): Promise<SignupResult> {
  const errors = validateSignup(input);
  if (errors.email || errors.consent) return { status: "invalid", errors };
  try {
    await send({ email: input.email.trim(), url });
    return { status: "sent" };
  } catch {
    return { status: "failed" };
  }
}
