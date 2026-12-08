export default function WorkspaceLoading() {
  return (
    <main className="trial-lock" aria-busy="true" aria-live="polite">
      <section>
        <span className="section-eyebrow">WORKSPACE</span>
        <h1>Opening your workspace…</h1>
        <p>Loading your store records and permissions.</p>
      </section>
    </main>
  );
}
