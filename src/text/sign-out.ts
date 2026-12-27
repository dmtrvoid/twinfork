// What ends the person's session: by the name of a control, by an address. The cookies are one jar for the versions on screen and the
// pages opened out of sight, so none of those does it. A leaf without dependencies.

/** A server may end the session at any request: the cookies are the person's versions' too. The Russian words: `vyiti`, `vykhod`. */
export const SIGNS_OUT =
  /\b(?:log|sign)[\s-]?(?:out|off)\b|^(?:\u0432\u044b\u0439\u0442\u0438|\u0432\u044b\u0445\u043e\u0434)(?:\s|$)/iu;

/** It ends the person's session as it is opened, or asked for by a script; a hash router's address too. */
export const signsOut = (address: string): boolean =>
  address.split(/[/?#&=]/).some((w) => /^(?:log|sign)[-_]?(?:out|off)(?:[-_.].*)?$/i.test(w));
