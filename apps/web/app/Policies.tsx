import { Brand } from "./Brand";
import { SiteFooter } from "./SiteFooter";

const policies = [
  {
    id: "privacy", title: "Privacy policy",
    sections: [
      ["Data we use", "TradeVelocity stores your username and a password hash. If email verification is enabled, it also uses your address to send a signup code and records your verified email. The workspace stores virtual orders, fills, balances, watchlists, preferences, and recent activity."],
      ["Why we use it", "We use account data to authenticate you, keep your workspace across devices, operate the shared paper exchange, prevent abuse, and help administrators monitor the service. Shared orders display anonymous trader labels, prices, and quantities."],
      ["Service providers", "Render hosts the app and PostgreSQL stores workspace data. When email verification is enabled, Brevo receives the email address and verification message to deliver the code. Market-data providers supply quotes and charts."],
      ["Retention and requests", "Account and trading records support your saved workspace. Signup codes expire after 10 minutes and expired verification records are cleared during later signup requests. Use the project’s support link to ask about accessing, correcting, or deleting your data. Keep private details out of public issues."],
    ],
  },
  {
    id: "agreement", title: "End-user agreement",
    sections: [
      ["Using TradeVelocity", "TradeVelocity is an educational paper-trading app. Orders, holdings, deposits, and withdrawals are virtual. Account balances cannot be redeemed or transferred into a real brokerage or bank account."],
      ["Your account", "Use an email address you control when verification is requested. Keep your password and verification codes private. You are responsible for activity you authorize on your account."],
      ["Availability and data", "The workspace and its data feeds can be interrupted or delayed. Simulated fills, virtual liquidity, and analytical outputs may differ from what happens in a real market. The app does not provide personalized financial advice."],
      ["Acceptable use", "Respect other traders, keep submissions lawful, and avoid impersonation, spam, unauthorized access, and attempts to disrupt the service."],
    ],
  },
  {
    id: "safety", title: "Safety and acceptable use",
    sections: [
      ["Paper trading safety", "Treat prices, forecasts, and simulated results as educational material. Review the price timestamp, quantity, and order limit before submitting a paper order."],
      ["Protect your account", "Use a unique password. Enter codes only on the TradeVelocity page that requested them. If you receive an unexpected signup code, ignore it."],
      ["Reporting an issue", "Report bugs or unsafe behaviour through the project support link. Keep passwords, access tokens, email codes, and account screenshots with private information out of public reports. Ask for a private channel before sharing a security finding."],
    ],
  },
  {
    id: "cookies", title: "Cookies and browser storage",
    sections: [
      ["Session cookies", "TradeVelocity uses a secure session cookie to keep you signed in. Account sessions can last up to seven days. Signing out ends the current session and clears its cookie."],
      ["Local preferences", "Browser storage remembers preferences such as your theme and can preserve local workspace settings. Clearing your browser data can remove local preferences and require you to sign in again."],
    ],
  },
] as const;

export default function Policies() {
  return <div className="tv2 tv2-site">
    <header className="tv2-site-header"><div className="tv2-site-width tv2-site-nav">
      <Brand /><a href="/login">Sign in</a><a className="tv2-button" href="/signup">Create account</a>
    </div></header>
    <main className="tv2-site-width tv2-policies">
      <h1>TradeVelocity policies</h1>
      <nav aria-label="Policy sections">{policies.map(policy => <a key={policy.id} href={`#${policy.id}`}>{policy.title}</a>)}</nav>
      {policies.map(policy => <section key={policy.id} id={policy.id} className="tv2-surface" aria-labelledby={`${policy.id}-heading`}>
        <h2 id={`${policy.id}-heading`}>{policy.title}</h2>
        {policy.sections.map(([heading, text]) => <div key={heading}><h3>{heading}</h3><p>{text}</p></div>)}
      </section>)}
      <p><a href="https://github.com/sgshiv001/TRADE-VELOCITY/issues/new">Project support</a></p>
    </main>
    <SiteFooter />
  </div>;
}
