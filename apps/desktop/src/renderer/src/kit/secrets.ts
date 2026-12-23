/**
 * Hides credentials in config text before it is drawn. Shared by the context
 * rows and the source pane's rendered views; the raw view shows the file as
 * it is on disk.
 */

export const HIDDEN = "••••";

// `auth`, `cookie` and `credential` are here on top of the obvious four
// because an `Authorization: Bearer …` header is a secret whatever it is called.
const SECRET_KEY = /token|secret|key|password|auth|cookie|credential/i;

/** Env vars and MCP headers whose name says they hold a credential. */
export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key);
}

const NAMED =
  "(?:[\\w.-]*(?:token|secret|passw(?:or)?d|credential|cookie|authorization|bearer|(?:api|access|private|auth|signing|encryption|client|account|service|subscription)[-_]?key)[\\w.-]*|pat|pwd|sig|key|auth)";

const NAMED_ONLY = new RegExp(`^${NAMED}$`, "i");

/**
 * A stricter test for names in ordinary settings, where `keybindings`,
 * `author` or `authMode` are not credentials.
 */
export function namesSecret(name: string): boolean {
  return NAMED_ONLY.test(name);
}

/**
 * `$TOKEN`, `${TOKEN}`, `$(cmd)` say where a secret comes from, not what it
 * is; a short number (`--max-tokens 100`) is no secret.
 */
const isHarmless = (value: string) => /^["']?(?:\$|%\w+%|\{env:|\d{1,6}["']?$)/.test(value);

const hide = (value: string) => (isHarmless(value) || value.length === 0 ? value : HIDDEN);

/** One shell word: quoted, or up to whitespace. */
const VALUE = `"(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s"',;&|)]+`;

const URL_USER = /(\b[a-z][\w+.-]*:\/\/)([^\s/@"']+)@/gi;
const URL_PARAM = new RegExp(`([?&#;]${NAMED}=)([^&#\\s"']+)`, "gi");
const SCHEME = /(\bBearer\s+(?=[^\s"',;]{8})|\b(?:Basic|Token)\s+(?=[^\s"',;]{16}))([^\s"',;]+)/gi;
const HEADER = /((?:\b[\w-]*(?:token|secret|key|cookie)|\bauthorization)\s*:\s*)(?!(?:Bearer|Basic|Token)\s)([^\s"',;][^"',;\n]*)/gi;
const JSON_PAIR = new RegExp(`("${NAMED}"\\s*:\\s*)("(?:[^"\\\\]|\\\\.)*")`, "gi");
const ASSIGNMENT = new RegExp(`((?:^|[\\s"'(;&|])(?:--?)?${NAMED}\\s?=\\s?)(${VALUE})`, "gim");
const FLAG = new RegExp(`((?:^|\\s)--?${NAMED}\\s+)(?!-)(${VALUE})`, "gi");
const CURL_USER = new RegExp(`((?:^|\\s)(?:-u|--user)[\\s=]+)(${VALUE})`, "g");
/** Token formats that identify themselves, wherever they appear. */
const KNOWN =
  /\b(?:sk|pk|rk)[-_][\w-]{16,}|\bgh[pousr]_\w{16,}|\bgithub_pat_\w{16,}|\bglpat-[\w-]{16,}|\bxox[a-z]-[\w-]{10,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[\w-]{30,}|\bnpm_\w{30,}|\bhf_\w{20,}|\beyJ[\w-]{10,}\.[\w-]+\.[\w-]*/g;
/** A long letters-and-digits run, as in `https://host/s/<key>/mcp`. */
const OPAQUE = /\b(?=[A-Za-z_]*\d)(?=\d*[A-Za-z])[A-Za-z0-9_]{32,}\b/g;

/** `text` with anything that reads as a credential replaced by `••••`. */
export function maskText(text: string): string {
  const keepLead = (_: string, lead: string, value: string) => lead + hide(value);
  return text
    .replace(URL_USER, (_, lead: string, user: string) => `${lead}${hide(user)}@`)
    .replace(URL_PARAM, keepLead)
    .replace(JSON_PAIR, (_, lead: string, value: string) =>
      isHarmless(value) ? lead + value : `${lead}"${HIDDEN}"`)
    .replace(SCHEME, keepLead)
    .replace(HEADER, keepLead)
    .replace(ASSIGNMENT, keepLead)
    .replace(FLAG, keepLead)
    .replace(CURL_USER, keepLead)
    .replace(KNOWN, HIDDEN)
    .replace(OPAQUE, HIDDEN);
}

/** Does `args[index]` hold the value of the credential flag before it? */
export function followsSecretFlag(args: readonly unknown[], index: number): boolean {
  const flag = args[index - 1];
  const value = args[index];
  return (
    typeof flag === "string" && typeof value === "string" &&
    /^--?[^\s=]+$/.test(flag) && !value.startsWith("-") && !isHarmless(value) &&
    namesSecret(flag.replace(/^--?/, ""))
  );
}

/** Is this string, stored under `name`, a credential to leave out entirely? */
export function hidesValue(name: string, value: string, strict: boolean): boolean {
  return value.length > 0 && !isHarmless(value) && (strict ? isSecretKey(name) : namesSecret(name));
}
