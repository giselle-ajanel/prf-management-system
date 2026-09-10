"use client";

import { useState, type FormEvent } from "react";

export type Credentials = { email: string; password: string };

export type LoginScreenProps = {
  onSubmit: (credentials: Credentials) => void | Promise<void>;
  /** Disables the form while the request is in flight. */
  busy?: boolean;
  /** Server-supplied failure text. Deliberately not made more specific by this component. */
  error?: string;
  /** Contextual message above the form — an ended session, a completed sign-out. */
  notice?: string;
  /** False when the deployment authenticates through SSO and the form should not be offered at all. */
  passwordLoginEnabled?: boolean;
  brandLines?: string[];
  /**
   * Demo accounts to offer as one-click sign-ins. Supplied only by a development or demo build; a real
   * deployment passes nothing and this whole section disappears.
   */
  demoAccounts?: DemoAccount[];
  /**
   * The password every demo account shares, when there is one. Rendered as a hint so a presenter can type
   * it from memory instead of clicking through the list. Empty in any build that has no shared password —
   * production included — and the hint disappears with it.
   */
  sharedPassword?: string;
};

export type DemoAccount = { label: string; email: string; password: string };

/**
 * The sign-in screen, and the only thing an unauthenticated visitor can reach.
 *
 * There is no role selector: which portal a person lands in is a property of their account, not a choice
 * made at the door. Signing in as a requester opens the request workspace; signing in as an approver opens
 * the review queue. Offering the role as an input would make the most important access decision in the
 * application into something the client asserts.
 *
 * The two panels below the form describe those portals so people know which account they need, not so they
 * can pick one.
 *
 * ```tsx
 * <LoginScreen onSubmit={signIn} busy={busy} error={error} notice={notice} />
 * ```
 */
export function LoginScreen({
  onSubmit,
  busy = false,
  error = "",
  notice = "",
  passwordLoginEnabled = true,
  brandLines = ["WOODCRAFT", "RANGERS"],
  demoAccounts = [],
  sharedPassword = "",
}: LoginScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !email || !password) return;
    // Trimmed at both ends: a pasted credential often carries a trailing space or newline.
    void onSubmit({ email: email.trim(), password: password.trim() });
  };

  return (
    <main className="loginPage">
      <section className="loginCard">
        <div className="loginBrand">
          <span className="loginMark">PRF</span>
          <div>
            {brandLines.map(word => (
              <strong key={word}>{word}</strong>
            ))}
            <small>Purchase Request Hub</small>
          </div>
        </div>

        <h1>Sign in</h1>
        <p className="loginLead">Use your Woodcraft Rangers account to create, review, and track purchase requests.</p>

        {notice && (
          <p className="loginNotice" role="status">
            {notice}
          </p>
        )}

        {passwordLoginEnabled ? (
          <form onSubmit={submit} noValidate>
            {/* aria-live so a screen reader announces a failed attempt without the focus moving. */}
            {error && (
              <p className="loginError" role="alert">
                {error}
              </p>
            )}
            <label>
              <span>Work email</span>
              <input
                type="email"
                name="email"
                autoComplete="username"
                autoFocus
                required
                disabled={busy}
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="you@woodcraftrangers.org"
              />
            </label>
            <label>
              <span>Password</span>
              {/* The field and its toggle share a wrapper so the button sits inside the input's edge. The
                  label stays wrapped around both, which keeps clicking the word "Password" focusing the
                  field. */}
              <span className="passwordField">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  className="peek"
                  tabIndex={0}
                  aria-label="Toggle password visibility"
                  aria-pressed={showPassword}
                  title={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword(shown => !shown)}
                >
                  <span aria-hidden="true">{showPassword ? "🙈" : "👁"}</span>
                  <span className="peekLabel">{showPassword ? "Hide" : "Show"}</span>
                </button>
              </span>
            </label>
            <button type="submit" className="loginSubmit" disabled={busy || !email || !password}>
              {busy ? "Signing in…" : "Sign in →"}
            </button>
          </form>
        ) : (
          <p className="loginSso">
            This deployment signs in through your organisation&rsquo;s single sign-on. Open the Hub from your
            staff portal and you will arrive already authenticated.
          </p>
        )}

        {demoAccounts.length > 0 && (
          <section className="demoAccounts">
            <h2>Trying it out? Pick a role.</h2>
            <p>
              These are demo accounts on this computer. Choosing one fills the form — then press Sign in.
            </p>
            {sharedPassword && (
              <p className="demoPassword">
                Default demo password for all accounts: <code>{sharedPassword}</code>
              </p>
            )}
            <ul>
              {demoAccounts.map(account => (
                <li key={account.email}>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                    }}
                  >
                    <strong>{account.label}</strong>
                    <span>{account.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="loginPortals">
          <div>
            <small>REQUESTER</small>
            <strong>Create and track requests</strong>
            <span>Start a PRF, save drafts, sign and submit, and follow your own requests through approval.</span>
          </div>
          <div>
            <small>APPROVER / FINANCE</small>
            <strong>Review, approve, and report</strong>
            <span>Work the review queue, approve or send back with a comment, and export the register.</span>
          </div>
        </div>

        <p className="loginFoot">
          Sessions end after an hour of inactivity. Purchase records are confidential — sign out when you are
          finished on a shared computer.
        </p>
      </section>
    </main>
  );
}
