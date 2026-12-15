// 가입·로그인을 허용할 이메일 목록을 다룬다.
// 목록은 .env의 ALLOWED_EMAILS에 쉼표로 구분해 적는다. (예: a@x.com,b@y.com)
// 이 값은 서버에서만 읽으므로 브라우저에는 노출되지 않는다.

/** 쉼표로 구분된 문자열을 소문자 이메일 목록으로 바꾼다. */
export function parseAllowedEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/** 허용 이메일 목록이 하나라도 설정되어 있는지 확인한다. */
export function hasAllowlist(raw: string | undefined = process.env.ALLOWED_EMAILS): boolean {
  return parseAllowedEmails(raw).length > 0;
}

/** 주어진 이메일이 허용 목록에 있는지 확인한다. 목록이 비어 있으면 아무도 허용하지 않는다. */
export function isEmailAllowed(
  email: string | null | undefined,
  raw: string | undefined = process.env.ALLOWED_EMAILS,
): boolean {
  if (!email) return false;
  return parseAllowedEmails(raw).includes(email.trim().toLowerCase());
}
