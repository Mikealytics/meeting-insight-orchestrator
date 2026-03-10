import Image from "next/image";
import Link from "next/link";

const REQUIRED_SCOPES = [
  "spark:kms",
  "spark:people_read",
  "meeting:schedules_read",
  "meeting:participants_read",
  "meeting:transcripts_read",
  "meeting:recordings_read",
];

export default function WebexHelpPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <Link href="/settings" className="inline-flex items-center text-small font-medium text-nav-activeText hover:underline">
        Back to Settings
      </Link>

      <section className="rounded-card border border-border bg-app-surface p-6 shadow-card">
        <p className="text-table-header text-text-muted">Webex setup help</p>
        <h1 className="mt-2 text-app-title text-text-primary">Choose the setup that fits you best</h1>
        <p className="mt-3 max-w-3xl text-body text-text-secondary">
          There are two ways to connect this app to Webex. The first way is the easiest for today. The second way
          takes a little more setup once, but lets you sign in with Webex from inside the app.
        </p>
      </section>

      <section id="temporary-key" className="rounded-card border border-border bg-app-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-section-title text-text-primary">Quick start for today</h2>
          <span className="inline-flex items-center rounded-full bg-nav-activeBg px-2.5 py-1 text-small font-medium text-nav-activeText">
            Recommended
          </span>
        </div>
        <p className="mt-3 text-body text-text-secondary">
          Use a temporary 12-hour Webex key. This is the fastest option when you want to try the app right away.
        </p>

        <ol className="mt-5 list-decimal space-y-3 pl-5 text-body text-text-primary">
          <li>
            Open{" "}
            <a href="https://developer.webex.com/" target="_blank" rel="noreferrer" className="text-nav-activeText hover:underline">
              developer.webex.com
            </a>{" "}
            and sign in with your Webex account.
          </li>
          <li>Click your profile picture in the top-right corner.</li>
          <li>Click Bearer to copy your temporary key.</li>
          <li>Return to this app and open Settings.</li>
          <li>Paste the key into Temporary 12-hour Webex key.</li>
          <li>Click Save temporary key, then click Check connection.</li>
        </ol>

        <div className="mt-5 rounded-card border border-border bg-app-sidebar p-4">
          <p className="text-table-header text-text-primary">Good to know</p>
          <p className="mt-1 text-small text-text-secondary">
            This key usually works for about 12 hours. If it stops working later, come back and paste a new one.
          </p>
        </div>

        <div className="mt-6 overflow-hidden rounded-card border border-border bg-[#08111F]">
          <Image
            src="/help/webex-temporary-key-guide.jpg?v=20260309c"
            alt="Illustrated guide showing where to click in developer.webex.com to copy a temporary Webex bearer key."
            width={1024}
            height={768}
            className="w-full"
          />
        </div>
      </section>

      <section id="stay-signed-in" className="rounded-card border border-border bg-app-surface p-6 shadow-card">
        <h2 className="text-section-title text-text-primary">Stay signed in with Webex</h2>
        <p className="mt-3 text-body text-text-secondary">
          This option takes a little longer to set up once. Webex needs to know which app is asking for permission
          before it can sign you in and send your meeting data back to this computer.
        </p>

        <ol className="mt-5 list-decimal space-y-3 pl-5 text-body text-text-primary">
          <li>
            Open{" "}
            <a href="https://developer.webex.com/" target="_blank" rel="noreferrer" className="text-nav-activeText hover:underline">
              developer.webex.com
            </a>{" "}
            and sign in.
          </li>
          <li>Create a new Webex Integration.</li>
          <li>When Webex asks for the Redirect URI, copy the exact value shown below.</li>
          <li>When Webex asks for permissions, select the six required permissions listed below.</li>
          <li>Save the integration and copy the Client ID and Client Secret shown by Webex.</li>
          <li>Return to this app and open Settings.</li>
          <li>Paste Client ID into Webex App ID and Client Secret into Webex App Secret.</li>
          <li>Click Save sign-in setup, then click Login with Webex.</li>
        </ol>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="rounded-card border border-border bg-app-sidebar p-4">
            <p className="text-table-header text-text-primary">Exact Redirect URI</p>
            <p className="mt-2 rounded-input bg-white px-3 py-2 font-mono text-small text-text-primary">
              http://127.0.0.1:8765/oauth/webex/callback
            </p>
          </div>

          <div className="rounded-card border border-border bg-app-sidebar p-4">
            <p className="text-table-header text-text-primary">Paste into this app</p>
            <p className="mt-2 text-small text-text-secondary">Client ID goes into Webex App ID.</p>
            <p className="mt-1 text-small text-text-secondary">Client Secret goes into Webex App Secret.</p>
          </div>
        </div>

        <div className="mt-4 rounded-card border border-border bg-app-sidebar p-4">
          <p className="text-table-header text-text-primary">Required Webex permissions</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {REQUIRED_SCOPES.map((scope) => (
              <li key={scope} className="rounded-input bg-white px-3 py-2 font-mono text-small text-text-primary">
                {scope}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 rounded-card border border-border bg-app-sidebar p-4">
          <p className="text-table-header text-text-primary">Where your sign-in setup is stored</p>
          <p className="mt-1 text-small text-text-secondary">
            When you save your Webex App ID and Webex App Secret in Settings, this app stores them encrypted on this
            computer so you do not have to type them every time.
          </p>
        </div>
      </section>
    </div>
  );
}
