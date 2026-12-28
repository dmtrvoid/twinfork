// Auto login with the test user from config.yml: on the login page fill the form the way a
// person would (React-controlled inputs need the native setter and an input event) and submit.
// The password is not in the page's config: once the form is there the agent asks the proxy
// for it (AGENT_LOGIN_PATH), which gives it to a same-origin request of the version only.
// A sent form is judged only once its answer is in: while a request of the page has none, or the document is on its way
// out (a form the browser sends itself), nothing is concluded, for no longer than a page may load; no answer by then —
// "failed", and the form is not sent over the one still on its way. A sign-in page the server answered with an error
// (5xx) has not come yet: its form gets a page's time, not LOGIN_FORM_MS.
// Two tries per tab session; still on the login page after that — "failed", said out loud. So is a form that was sent and went
// while the address stayed (a code to type, a link sent by e-mail, a spinner that never ends): the agent has nothing more to do there.
// An app that draws its sign-in form over whatever page is open (no login page to go to) is
// signed in where the form is, but only a form that reads as a sign-in by itself (`LoginForm.signIn`): off the
// login page a change-password or a sign-up form must not get the test user. On the login page a form of a password alone
// is the sign-in of a one-owner app (PostOwl): the password goes in, the user is not asked for.
// An app that shows a guest its pages never leads to its form: the agent opens the login page itself, once per tab and run, and
// comes back to the page it left. Not where this version is signed in already — in this tab (`state`) or in another one of the
// same browser (`LoginEnv.session`).
// Once the session has stayed signed in, the login page is the person's: a logout lands there
// and must stay there, otherwise the form would sign straight back in. That is of one run of the
// pair (`AgentConfig.run`): a new pair of the same branch in the same tab signs in again.
// So is a login page the portal leads a signed-in version to (`led`): it is asked for to be seen — a page the branch changed —
// and is not filled. An app that takes its user away from there, or brings them back to the form by itself, does as before.
// Where the project's own code made the user's session (`LoginAs.session`), the form is not filled but passed by: at the moment it
// would be sent the page goes for the session (`passBy`), and the rest — the tries, the way back — is the same.
import {
  AGENT_LOGIN_PATH,
  type AgentConfig,
  type LoginState,
  SESSION_PATH,
  withSession,
} from "../compare/protocol.js";
import { bare, isLoginPage } from "../compare/sign-in.js";
import {
  LOGIN_BLOCKED_MAX,
  LOGIN_BOUNCE_MS,
  LOGIN_FORM_MS,
  LOGIN_RETRY_MS,
  LOGIN_TRIES,
  PAGE_LOAD_MAX_MS,
} from "../text/rules.js";
import { realNow } from "./clock.js";
import { browserMark } from "./cookies.js";
import { here, setFieldValue as setValue, isVisible as visible } from "./dom.js";
import { submitForm } from "./own-dom.js";

/** A field that names itself as the user's: user, email or login in its name or id. */
const USER_NAME = /user|email|login/i;

/** What the tab keeps of a «failed» said of a form that went (`AutoLogin.unanswered`); every other state is kept as it is. */
const UNANSWERED = "unanswered";

/** The page's own fetch, before the step engine wraps it: asking for the password is not a step. */
const nativeFetch: typeof fetch | undefined =
  typeof window === "undefined" ? undefined : window.fetch.bind(window);

/** The login form as found on the page: a password field and, next to it, a user field. */
export interface LoginForm {
  /**
   * It reads as a sign-in by itself, wherever it stands: the only visible password field of the document (not
   * `autocomplete="new-password"`) and a user field that says it is one (`autocomplete` username or email, an email
   * field, or user / email / login in its name or id).
   */
  signIn: boolean;
  fill(user: string, password: string): void;
  /** Submits it; `unhandled` runs if the app left the submit event alone (not hydrated yet). */
  submit(unhandled: () => void): void;
}

/** What AutoLogin needs from the world: the clock, a tab-lifetime store and the page. */
export interface LoginEnv {
  now(): number;
  storage: {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
  };
  /** «This browser is signed in to this version», told to its other tabs; it lives as long as the browser's session does. */
  session: { get(key: string): boolean; set(key: string, on: boolean): void };
  /** location.pathname */
  pathname(): string;
  /** location.hash */
  hash(): string;
  /** pathname + search */
  where(): string;
  /** The visible login form, or null while no password field is rendered. */
  form(): LoginForm | null;
  /** The test user's password from the proxy; null — the proxy has none or refused. */
  password(): PromiseLike<string | null>;
  assign(url: string): void;
  /** The document at `url` asked for anew, though only the fragment differs from the one here, or nothing does. */
  anew(url: string): void;
  /** To a page of the app the way its own links go: what it keeps in memory stays (`Navigation.go`). */
  go(path: string): void;
  /**
   * When the page's last request was answered (Date.now); 0 — it asked nothing. null — a request has no answer yet, or
   * the document is on its way out.
   */
  answered(): number | null;
}

/**
 * The user's session in place of a form. It goes back to the page it was asked on — the app may know where it led the guest
 * from —, and from a sign-in page that stands there for the signed-in too, to the first page of the app.
 */
function passBy(signIn: boolean): LoginForm {
  return {
    signIn,
    fill() {},
    submit() {
      const been = document.referrer.startsWith(location.origin + SESSION_PATH);
      const back = !been && (signIn || location.search !== "");
      location.assign(withSession(back ? here() + location.hash : "/"));
    },
  };
}

/** The real thing: Date, sessionStorage, location and the document's form. `answered` — of the page's requests; `session` — `LoginAs`'s. */
export function pageEnv(
  go: (path: string) => void = (path) => location.assign(path),
  answered: () => number | null = () => 0,
  session = false,
): LoginEnv {
  // A form the browser sends itself, or a `location` set by the app: the answer is the next document.
  let leaving = false;
  if (typeof window !== "undefined") {
    addEventListener("beforeunload", () => {
      leaving = true;
    });
    addEventListener("pageshow", () => {
      leaving = false;
    });
  }
  return {
    answered: () => (leaving ? null : answered()),
    now: () => realNow(),
    storage: {
      get: (k) => sessionStorage.getItem(k),
      set: (k, v) => sessionStorage.setItem(k, v),
      remove: (k) => sessionStorage.removeItem(k),
    },
    session: browserMark,
    pathname: () => location.pathname,
    hash: () => location.hash,
    where: here,
    go,
    assign: (url) => location.assign(url),
    anew(url) {
      const to = new URL(url, location.href);
      const same = to.hash !== "" && to.href.split("#")[0] === location.href.split("#")[0];
      location.assign(to);
      if (same) location.reload();
    },
    async password() {
      if (session) return "";
      const res = await (nativeFetch ?? fetch)(AGENT_LOGIN_PATH, {
        cache: "no-store",
        credentials: "omit",
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { password?: unknown };
      return typeof body.password === "string" ? body.password : null;
    },
    form() {
      if (session) return passBy(formOf()?.signIn ?? false);
      return formOf();
    },
  };
}

/** The visible sign-in form of the document. */
function formOf(): LoginForm | null {
  const passwords = [
    ...document.querySelectorAll<HTMLInputElement>('input[type="password"]'),
  ].filter(visible);
  const password = passwords[0];
  if (!password) return null;
  const scope: ParentNode = password.form ?? document;
  const named = (i: HTMLInputElement) => USER_NAME.test(i.name + i.id);
  const user = [...scope.querySelectorAll<HTMLInputElement>("input")].find(
    (i) => i !== password && visible(i) && (["email", "text", "tel"].includes(i.type) || named(i)),
  );
  return {
    // A getter: only a form off the login page is asked, on each check of the page.
    get signIn() {
      const says =
        !!user &&
        (/^(username|email)$/i.test(user.autocomplete) || user.type === "email" || named(user));
      return says && passwords.length === 1 && !/new-password/i.test(password.autocomplete);
    },
    fill(u, p) {
      if (user) setValue(user, u);
      setValue(password, p);
    },
    submit(unhandled) {
      const form = password.form;
      // If the app does not take the submit (not hydrated yet), the browser would send the
      // form itself — a GET puts the password into the URL. Stop that; the caller retries. A form the server takes
      // by POST (Django, Go templates, Rails: no script at all) is the browser's to send: the password goes in
      // the body, and holding it back left every server-rendered sign-in on its login page.
      if (form) {
        const guard = (e: Event) => {
          if (e.defaultPrevented || postsItself(e)) return;
          e.preventDefault();
          unhandled();
        };
        addEventListener("submit", guard, { once: true });
        setTimeout(() => removeEventListener("submit", guard), 0);
      }
      const button = scope.querySelector<HTMLElement>(
        'button[type="submit"], input[type="submit"], button:not([type])',
      );
      // Through the prototype — a control named «requestSubmit» must not shadow it.
      if (form && "requestSubmit" in HTMLFormElement.prototype)
        submitForm(form, button instanceof HTMLButtonElement ? button : undefined);
      else button?.click();
    },
  };
}

/** A submit the browser sends by POST: the method of the button that submitted it, else of its form. */
function postsItself(e: Event): boolean {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return false;
  const by = (e as SubmitEvent).submitter;
  const method =
    by instanceof HTMLButtonElement && by.hasAttribute("formmethod") ? by.formMethod : form.method;
  return method === "post";
}

export class AutoLogin {
  state: LoginState = "none";
  private key: string;
  /** A submit in flight: give the app time to answer before judging or retrying. */
  private lastTry = 0;
  /** The page has settled once (hydrated SPAs handle their forms only after that). */
  private ready = false;
  /** Submits the app did not take (still loading its JS); after many, give up loudly. */
  private blocked = 0;
  /** The password, once the proxy gave it; it lives in this page's memory only. */
  private password: string | null = null;
  private asking = false;
  /** The proxy would not give the password (or did not answer): said out loud, not retried. */
  private refused = false;
  /** Since when this document waits for the login page it asked for: nothing on it is the answer. 0 — it did not ask. */
  private leaving = 0;
  /** Since when this document waits to be loaded anew (`beginAnew`): what it draws meanwhile is not to be filled. 0 — it does not. */
  private renewing = 0;
  /** Since when the login page stands without its form. */
  private formless = 0;
  /** A form the agent will fill is on the page: at once, or when its last submit had its time. */
  private due = false;
  /** On the way back from the visit (`comeBack`): where from, and since when. */
  private returning: { from: string; at: number } | null = null;
  /** This document has stood on the login page `shown` to the person: once off it, that is over. */
  private stood = false;
  /** The last word on `signsIn`. */
  private told: boolean;

  constructor(
    private cfg: AgentConfig,
    /** `at` — with «ok»: when the page it led to began (`check`); `visit` — with «trying»: this page is left for the sign-in. */
    private report: (s: LoginState, at?: number, visit?: boolean) => void,
    private env: LoginEnv = pageEnv(),
    /** `signsIn` changed. */
    private wait: (on: boolean) => void = () => {},
    /** The sign-in this document is of, where each is one of its own: the tab may have had others, their tries are not its. */
    afresh?: string,
  ) {
    // Of this run of the pair: a new pair of the same branch in the same tab is not handed over.
    const run = cfg.run === undefined ? "" : `.${cfg.run}`;
    this.key = `__twinfork_login_${cfg.pair}${run}_${cfg.side}`;
    if (afresh !== undefined) this.beginOnce(afresh);
    this.resume();
    this.told = this.signsIn;
  }

  /**
   * The sign-in is not over: under way, on its way back, or — until the page has settled — not begun yet, which `state` cannot
   * tell from «not needed». Who drives the page waits for it: the sign-in reloads it and leads it away.
   */
  get signsIn(): boolean {
    if (!this.cfg.login || this.state === "failed" || this.state === "guest") return false;
    if (!this.ready || this.state === "trying") return true;
    if (this.due || this.asking || this.leaving > 0) return true;
    if (this.back !== null || this.returning !== null) return true;
    // A sign-in page that has not drawn its form yet. Signed in (`ok`), it has none to draw.
    return (
      this.state === "none" && this.formless > 0 && this.env.now() - this.formless < this.formWait
    );
  }

  /** Of «failed»: the form was filled, sent and went, and the page after it is the login page still (a code to type). */
  get sent(): boolean {
    return this.state === "failed" && this.formless > 0 && this.tries > 0;
  }

  /** How long this login page gets to draw its form. A server's error page is not the login page yet. */
  private get formWait(): number {
    return this.cfg.status >= 500 ? PAGE_LOAD_MAX_MS : LOGIN_FORM_MS;
  }

  private tell() {
    const on = this.signsIn;
    if (on === this.told) return;
    this.told = on;
    this.wait(on);
  }

  /**
   * What is said of the sign-in is of the tab, like the tries — in
   * a multi-page app the sign-in ends its document (the app sends the browser to its next page), and
   * that page's agent starts anew. Off the login page, a submit the last document left in flight is a
   * success, as leaving the form is in one document; a session signed in stays «ok». On the login page a
   * sign-in under way goes on: the server's answer to the form may be another document there (a code to type). Any other
   * starts from «none»: the tries and the hand-over decide there.
   */
  private resume() {
    if (!this.cfg.login) return;
    const was = this.env.storage.get(`${this.key}_state`);
    if (this.onLoginPage()) {
      if (this.shown && was === "ok") {
        this.state = "ok";
        return;
      }
      // The form was sent in the document before, or the agent came here from the page it left.
      if (was === "trying" && (this.back !== null || this.tries > 0)) this.state = "trying";
      // «Failed» of a form that went is said again once this document stands without one (`look`).
      else if (was !== UNANSWERED) this.keep("none");
      return;
    }
    this.shown = false;
    // Not signed in after its tries: so on every page until a retry.
    if (was === "guest" || was === "failed") {
      this.state = "guest";
      this.keep("guest");
      return;
    }
    // Signed in by another tab of this browser: this one finds the session there.
    if (was === null && this.env.session.get(this.key)) {
      this.state = "ok";
      this.keep("ok");
      return;
    }
    if (was !== "trying" && was !== "ok" && was !== UNANSWERED) return;
    // The server took the visit off the login page before any form was sent: nobody signed in here.
    if (was === "trying" && this.back !== null && !this.tries) {
      this.keep("none");
      return;
    }
    if (was !== "ok") this.leftAt = this.env.now();
    // Said by the first snapshot (Page reads `state`): a report now would come before the hello.
    this.state = "ok";
    this.keep("ok");
  }

  /** The first document of the sign-in `name`: what the tab and the browser keep of the one before is over. */
  private beginOnce(name: string) {
    const { storage } = this.env;
    if (storage.get(`${this.key}_of`) === name) return;
    for (const of of ["", "_state", "_left", "_own", "_back", "_visited", "_shown"])
      storage.remove(`${this.key}${of}`);
    storage.set(`${this.key}_of`, name);
    this.env.session.set(this.key, false);
  }

  /** When we left the login page after a submit; a quick bounce back is not a success. Of the tab. */
  private get leftAt(): number {
    return Number(this.env.storage.get(`${this.key}_left`) ?? "0");
  }
  private set leftAt(t: number) {
    if (t) this.env.storage.set(`${this.key}_left`, String(t));
    else this.env.storage.remove(`${this.key}_left`);
  }

  /** Signed in for good once: later arrivals at the login form (a logout) are not ours to fill. */
  private get handedOver(): boolean {
    return this.env.storage.get(`${this.key}_own`) === "1";
  }
  private set handedOver(v: boolean) {
    if (v) this.env.storage.set(`${this.key}_own`, "1");
    else this.env.storage.remove(`${this.key}_own`);
  }

  /** The address the agent left for the login page, to come back to; null — it is on no visit. */
  private get back(): string | null {
    return this.env.storage.get(`${this.key}_back`);
  }
  private set back(address: string | null) {
    if (address === null) this.env.storage.remove(`${this.key}_back`);
    else this.env.storage.set(`${this.key}_back`, address);
  }

  /** The portal led this version, signed in, to the login page: it is there to be looked at. Of the tab, over once left. */
  private get shown(): boolean {
    return this.env.storage.get(`${this.key}_shown`) === "1";
  }
  private set shown(v: boolean) {
    this.stood = false;
    if (v) this.env.storage.set(`${this.key}_shown`, "1");
    else this.env.storage.remove(`${this.key}_shown`);
  }

  /** The agent went to the login page by itself in this tab: it does so once. */
  private get visited(): boolean {
    return this.env.storage.get(`${this.key}_visited`) === "1";
  }

  private get tries(): number {
    return Number(this.env.storage.get(this.key) ?? "0");
  }
  private set tries(n: number) {
    this.env.storage.set(this.key, String(n));
  }

  private onLoginPage(): boolean {
    const login = this.cfg.login;
    return login !== null && isLoginPage(login, this.env.pathname(), this.env.hash());
  }

  private address(): string {
    return this.env.where() + this.env.hash();
  }

  /** To the login page, the address here kept for the way back. */
  private visit(login: { path: string }) {
    const here = this.address();
    this.back = here;
    this.leaving = this.env.now();
    this.env.assign(`${login.path}?next=${encodeURIComponent(here)}`);
  }

  /** The visit is over: to the page it began on, unless the app led there itself. */
  private comeBack() {
    const to = this.back;
    if (to === null) return;
    this.back = null;
    const from = this.address();
    if (bare(to) === bare(from)) return;
    this.returning = { from, at: this.env.now() };
    this.env.go(to);
  }

  private set(s: LoginState, at?: number, visit = false) {
    if (this.state === s) return;
    this.state = s;
    this.keep(s);
    if (s !== "trying") this.env.session.set(this.key, s === "ok");
    this.report(s, at, visit);
  }

  /** «Failed» was said of a form that went, not of one that stayed: the app may still let the person in (a code typed by hand). */
  private get unanswered(): boolean {
    return this.env.storage.get(`${this.key}_state`) === UNANSWERED;
  }

  /** The state for the tab's next document (`resume`). */
  private keep(s: LoginState | typeof UNANSWERED) {
    if (s === "none") this.env.storage.remove(`${this.key}_state`);
    else this.env.storage.set(`${this.key}_state`, s);
  }

  /** The first settled snapshot: from now on the form is the app's, not the server's HTML. */
  settled() {
    this.ready = true;
    this.check();
  }

  /**
   * Called on navigation, after DOM changes and once a second. `since` — what could have taken the form away: when the address
   * changed, else when the page's last request was answered. By now the page after it may have asked for its data already.
   */
  check(since = 0) {
    this.look(since);
    this.tell();
  }

  private look(since: number) {
    const login = this.cfg.login;
    if (!login) return;
    if (this.renewing && this.env.now() - this.renewing < PAGE_LOAD_MAX_MS) return;
    if (this.showing()) return;
    if (!this.ready) {
      this.announce();
      return;
    }
    const back = this.returning;
    if (back && (this.address() !== back.from || this.env.now() - back.at >= PAGE_LOAD_MAX_MS))
      this.returning = null;
    const form = this.formHere();
    this.due = form !== null && !this.handedOver;
    const onLoginPage = this.onLoginPage();
    if (form || !onLoginPage) this.formless = 0;
    if (onLoginPage) this.leaving = 0;
    if (!onLoginPage && !form) {
      if (this.leaving) {
        if (this.env.now() - this.leaving >= PAGE_LOAD_MAX_MS) this.set("failed");
      } else if (this.state === "trying" && this.back !== null && !this.tries) {
        // The app took the visit off its login page, no form sent: nobody signed in here.
        this.set("none");
        this.comeBack();
      } else if (this.state === "trying" || this.unanswered) {
        const now = this.env.now();
        this.leftAt = now;
        // Nothing the form waited for came since its submit: it went by itself, now.
        this.set("ok", since >= this.lastTry ? since : now);
        this.comeBack();
      } else if (this.back !== null && this.state !== "failed") {
        // The sign-in ended its document: this is the page after it.
        this.comeBack();
      } else if (
        this.state === "ok" &&
        this.leftAt &&
        this.env.now() - this.leftAt > LOGIN_BOUNCE_MS
      ) {
        // Stayed signed in: the tries are spent only by bounces back to the form.
        this.tries = 0;
        this.leftAt = 0;
        this.handedOver = true;
      } else if (this.state === "failed") {
        this.back = null;
        this.set("guest"); // a public page: being stuck on the login form is over, and nobody is signed in
      } else if (this.state === "none" && !this.visited && !this.handedOver) {
        this.env.storage.set(`${this.key}_visited`, "1");
        this.set("trying", undefined, true);
        this.visit(login);
      }
      return;
    }
    if (!form) {
      // Not rendered yet, or gone.
      this.formless ||= this.env.now();
      // The app draws its login page without a form to the user signed in: a document opened here says so too.
      if (this.state === "none" && this.env.session.get(this.key)) this.set("ok");
      else if (this.back !== null) {
        // A visited page that never draws one is no login page.
        if (this.env.now() - this.formless >= this.formWait) this.set("failed");
      } else if (
        (this.state === "trying" && this.env.now() - this.formless >= PAGE_LOAD_MAX_MS) ||
        (this.state === "none" && this.unanswered)
      ) {
        // The form went and no page came in the time a page gets — in this document, or in the one before.
        this.set("failed");
        this.keep(UNANSWERED);
      }
      return;
    }
    // The form is back: from here on a failure is the form's own.
    if (this.unanswered) this.keep("failed");
    if (this.handedOver) {
      this.set("none");
      this.env.session.set(this.key, false);
      return;
    }
    if (this.awaitsAnswer()) return;
    if (this.tries >= LOGIN_TRIES) {
      this.set("failed");
      return;
    }
    // Off the login page a form is filled only if it reads as a sign-in (`formHere`); on it, a password alone is one too.
    if (this.refused) {
      this.set("failed");
      return;
    }
    if (this.password === null) {
      this.ask();
      return;
    }
    this.tries = this.tries + 1;
    this.lastTry = this.env.now();
    this.set("trying");
    form.fill(login.user, this.password);
    form.submit(() => {
      this.blocked += 1;
      if (this.blocked < LOGIN_BLOCKED_MAX) this.tries = Math.max(0, this.tries - 1);
    });
  }

  /** The version stands on the login page it was led to signed in: nothing here is the agent's to do. */
  private showing(): boolean {
    if (!this.shown || this.state !== "ok") return false;
    if (this.onLoginPage()) {
      this.stood = true;
      this.due = false;
      this.formless = 0;
      return true;
    }
    if (this.stood) this.shown = false;
    return false;
  }

  /**
   * The form sent from this document is not to be judged yet: its answer is still to come, or came a moment ago and the
   * app has not acted on it. No longer than a page may load; no answer by then is a failure of its own.
   */
  private awaitsAnswer(): boolean {
    if (!this.lastTry) return false;
    const now = this.env.now();
    const answered = this.env.answered();
    if (now - this.lastTry >= PAGE_LOAD_MAX_MS) {
      if (answered !== null) return false;
      // A late answer finds the tries spent: the failure stays as it was said, until «retry».
      this.tries = LOGIN_TRIES;
      this.set("failed");
      return true;
    }
    return answered === null || now - Math.max(this.lastTry, answered) < LOGIN_RETRY_MS;
  }

  /**
   * The form the agent will fill is on the page, the page has not settled yet — say
   * «trying» now, not at the submit. From this moment the version's requests are the sign-in's,
   * not the person's: the portal leaves them out of the backend comparison.
   */
  private announce() {
    if (this.state !== "none" || this.handedOver) return;
    if (this.tries >= LOGIN_TRIES || this.refused) return;
    if (this.formHere()) this.set("trying");
  }

  /** The form to fill here: on the login page any; elsewhere one the app drew over the page that reads as a sign-in. */
  private formHere(): LoginForm | null {
    const form = this.env.form();
    return this.onLoginPage() || form?.signIn ? form : null;
  }

  /** The form is there and the password is not: ask the proxy once, then carry on with `check`. */
  private ask() {
    if (this.asking) return;
    this.asking = true;
    const done = (password: string | null) => {
      this.asking = false;
      this.password = password;
      this.refused = password === null;
      this.check();
    };
    this.env.password().then(done, () => done(null));
  }

  /**
   * The portal takes the page to `path`. Signed in, a version led to the login page is there to show it: filled again, it was
   * taken away from what the branch changed there.
   */
  led(path: string) {
    const login = this.cfg.login;
    if (!login) return;
    const [address = "", hash = ""] = path.split("#");
    this.shown =
      this.state === "ok" && isLoginPage(login, address.split("?")[0] ?? "", hash && `#${hash}`);
  }

  retry() {
    if (this.onLoginPage() && !this.formHere()) {
      this.beginAnew();
      return;
    }
    this.tries = 0;
    this.lastTry = 0;
    this.password = null;
    this.refused = false;
    this.handedOver = false;
    this.shown = false;
    this.state = "none";
    this.keep("none");
    const login = this.cfg.login;
    if (!login) return;
    this.formless = 0;
    if (this.onLoginPage() || this.formHere()) this.check();
    else this.visit(login);
    this.tell();
  }

  /**
   * Again from a login page with no form to fill (the site asks for a code): the page is asked for anew, and its document
   * goes on; till it comes, this one stands as it was said. The form sent before counts as one try: a site that keeps
   * asking for the code there has no form to give back, and that is said at once, not waited for.
   */
  private beginAnew() {
    const { sent } = this;
    this.renewing = this.env.now();
    this.tries = sent ? 1 : 0;
    this.keep(sent ? UNANSWERED : "none");
    if (this.cfg.login) this.env.anew(this.cfg.login.path);
  }
}
