export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Privacy Policy</h1>
      <p className="mt-1 text-sm text-zinc-500">Cloud Explorer website and iOS app. Last updated December 13, 2026.</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
        <section>
          <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">What we collect</h2>
          <p>
            Nothing about you. Cloud Explorer has no accounts, no ads, no analytics and no tracking, and it does not
            collect personal information.
          </p>
        </section>
        <section>
          <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">What is sent to the server</h2>
          <p>
            When you browse, search or use Ask, the app sends that request (for example, the words you typed) to the
            Cloud Explorer server so it can return results. The text is used only to answer the request. It is not
            linked to you and is not shared with anyone. Like any web server, the host may keep standard technical logs
            (such as IP address and time of request) for operating and securing the service.
          </p>
        </section>
        <section>
          <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">What stays on your device</h2>
          <p>
            Saved commands, recently viewed commands and offline copies are stored only on your device. They are never
            uploaded. Deleting the app removes them.
          </p>
        </section>
        <section>
          <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">Third parties</h2>
          <p>
            We do not use third-party analytics, advertising or tracking services. Links to NIST or other sites open
            those sites, which have their own policies.
          </p>
        </section>
        <section>
          <h2 className="mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">Changes</h2>
          <p>If this policy changes, the updated version and date will appear on this page.</p>
        </section>
      </div>
    </div>
  );
}
