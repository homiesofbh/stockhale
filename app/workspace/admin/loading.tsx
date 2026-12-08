export default function AdminLoading() {
  return (
    <main className="trial-lock" aria-busy="true" aria-live="polite">
      <section>
        <span className="section-eyebrow">ADMINISTRATION</span>
        <h1>Loading administration…</h1>
        <p>Fetching workspaces, subscriptions, and testimonial reviews.</p>
      </section>
    </main>
  );
}
