// Auto login with the test user from config.yml: on the login page fill the form the way a
// person would (React-controlled inputs need the native setter and an input event) and submit.
// The password is not in the page's config: once the form is there the agent asks the proxy
// for it (AGENT_LOGIN_PATH), which gives it to a same-origin request of the version only.
// Two tries per tab session; still on the login page after that — "failed", said out loud.
// An app that draws its sign-in form over whatever page is open (no login page to go to) is
// signed in where the form is, but only a form that reads as a sign-in by itself (`LoginForm.signIn`): off the
// login page a change-password or a sign-up form must not get the test user. On the login page a form of a password alone
// is the sign-in of a one-owner app (PostOwl): the password goes in, the user is not asked for.
// Once the session has stayed signed in, the login page is the person's: a logout lands there
// and must stay there, otherwise the form would sign straight back in. That is of one run of the
// pair (`AgentConfig.run`): a new pair of the same branch in the same tab signs in again.
import { AGENT_LOGIN_PATH, type AgentConfig, type LoginState } from "../compare/protocol.js";
import { LOGIN_BLOCKED_MAX, LOGIN_BOUNCE_MS, LOGIN_RETRY_MS, LOGIN_TRIES } from "../text/rules.js";
import { here, setFieldValue as setValue, isVisible as visible } from "./dom.js";
import { submitForm } from "./own-dom.js";

/** A field that names itself as the user's: user, email or login in its name or id. */
const USER_NAME = /user|email|login/i;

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
  /** location.pathname */
  pathname(): string;
  /** pathname + search */
  where(): string;
  /** The visible login form, or null while no password field is rendered. */
  form(): LoginForm | null;
  /** The test user's password from the proxy; null — the proxy has none or refused. */
  password(): PromiseLike<string | null>;
  assign(url: string): void;
}

/** The real thing: Date, sessionStorage, location and the document's form. */
export function pageEnv(): LoginEnv {
  return {
    now: () => Date.now(),
    storage: {
      get: (k) => sessionStorage.getItem(k),
      set: (k, v) => sessionStorage.setItem(k, v),
      remove: (k) => sessionStorage.removeItem(k),
    },
    pathname: () => location.pathname,
    where: here,
    assign: (url) => location.assign(url),
    async password() {
      const res = await (nativeFetch ?? fetch)(AGENT_LOGIN_PATH, {
        cache: "no-store",
        credentials: "omit",
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { password?: unknown };
      return typeof body.password === "string" ? body.password : null;
    },
    form() {
      const passwords = [
        ...document.querySelectorAll<HTMLInputElement>('input[type="password"]'),
      ].filter(visible);
      const password = passwords[0];
      if (!password) return null;
      const scope: ParentNode = password.form ?? document;
      const named = (i: HTMLInputElement) => USER_NAME.test(i.name + i.id);
      const user = [...scope.querySelectorAll<HTMLInputElement>("input")].find(
        (i) =>
          i !== password && visible(i) && (["email", "text", "tel"].includes(i.type) || named(i)),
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

  constructor(
    private cfg: AgentConfig,
    private report: (s: LoginState) => void,
    private env: LoginEnv = pageEnv(),
  ) {
    // Of this run of the pair: a new pair of the same branch in the same tab is not handed over.
    const run = cfg.run === undefined ? "" : `.${cfg.run}`;
    this.key = `__twinfork_login_${cfg.pair}${run}_${cfg.side}`;
    this.resume();
  }

  /**
   * What is said of the sign-in is of the tab, like the tries — in
   * a multi-page app the sign-in ends its document (the app sends the browser to its next page), and
   * that page's agent starts anew. Off the login page, a submit the last document left in flight is a
   * success, as leaving the form is in one document; a session signed in stays «ok». The login page
   * starts from «none» as it always did: the tries and the hand-over decide there.
   */
  private resume() {
    if (!this.cfg.login) return;
    const was = this.env.storage.get(`${this.key}_state`);
    if (this.onLoginPage()) {
      this.env.storage.remove(`${this.key}_state`);
      return;
    }
    if (was !== "trying" && was !== "ok") return;
    if (was === "trying") this.leftAt = this.env.now();
    // Said by the first snapshot (Page reads `state`): a report now would come before the hello.
    this.state = "ok";
    this.keep("ok");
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

  private get tries(): number {
    return Number(this.env.storage.get(this.key) ?? "0");
  }
  private set tries(n: number) {
    this.env.storage.set(this.key, String(n));
  }

  private onLoginPage(): boolean {
    const login = this.cfg.login;
    return login !== null && this.env.pathname() === login.path;
  }

  private set(s: LoginState) {
    if (this.state === s) return;
    this.state = s;
    this.keep(s);
    this.report(s);
  }

  /** The state for the tab's next document (`resume`). */
  private keep(s: LoginState) {
    if (s === "none") this.env.storage.remove(`${this.key}_state`);
    else this.env.storage.set(`${this.key}_state`, s);
  }

  /** The first settled snapshot: from now on the form is the app's, not the server's HTML. */
  settled() {
    this.ready = true;
    this.check();
  }

  /** Called on navigation, after DOM changes and once a second. */
  check() {
    const login = this.cfg.login;
    if (!login) return;
    if (!this.ready) {
      this.announce();
      return;
    }
    const form = this.formHere();
    if (!this.onLoginPage() && !form) {
      if (this.state === "trying") {
        this.leftAt = this.env.now();
        this.set("ok");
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
        this.set("none"); // a public page: being stuck on the login form is over
      }
      return;
    }
    if (!form) return; // the form has not rendered yet
    if (this.handedOver) {
      this.set("none");
      return;
    }
    if (this.env.now() - this.lastTry < LOGIN_RETRY_MS) return;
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

  retry() {
    this.tries = 0;
    this.password = null;
    this.refused = false;
    this.handedOver = false;
    this.state = "none";
    this.keep("none");
    const login = this.cfg.login;
    if (!login) return;
    if (this.onLoginPage() || this.formHere()) this.check();
    else this.env.assign(`${login.path}?next=${encodeURIComponent(this.env.where())}`);
  }
}
