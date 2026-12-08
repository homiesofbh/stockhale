"use client";

import { useState, type FormEvent } from "react";
import { submitTestimonialAction } from "@/app/actions/testimonials";
import type { PublicTestimonialDto } from "@/lib/dto/admin.dto";

export function TestimonialSectionClient({
  items,
}: {
  items: PublicTestimonialDto[];
}) {
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    setBusy(true);
    setNotice("");
    try {
      const form = new FormData(element);
      const result = await submitTestimonialAction({
        name: String(form.get("name") || ""),
        business: String(form.get("business") || ""),
        quote: String(form.get("quote") || ""),
        rating: Number(form.get("rating")),
      });
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      element.reset();
      setShowForm(false);
      setNotice("Thanks. Your testimonial is awaiting admin review.");
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not submit testimonial.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="testimonial-section" aria-labelledby="testimonial-title">
      <div className="testimonial-heading">
        <div>
          <span className="section-eyebrow">FROM THE SHOP FLOOR</span>
          <h2 id="testimonial-title">Good work, in their words.</h2>
          <p>Testimonials are shared after review by our team.</p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() => {
            setShowForm((visible) => !visible);
            setNotice("");
          }}
        >
          Share your experience
        </button>
      </div>
      {notice && (
        <p className="testimonial-notice" role="status">
          {notice}
        </p>
      )}
      {showForm && (
        <form className="testimonial-form" onSubmit={submit}>
          <label>
            Your name
            <input name="name" required maxLength={120} />
          </label>
          <label>
            Business (optional)
            <input name="business" maxLength={160} />
          </label>
          <label>
            Rating
            <select name="rating" defaultValue="5">
              {[5, 4, 3, 2, 1].map((value) => (
                <option key={value} value={value}>
                  {value} stars
                </option>
              ))}
            </select>
          </label>
          <label className="testimonial-quote-field">
            Your testimonial
            <textarea name="quote" required maxLength={1200} rows={4} />
          </label>
          <p>
            Only workspace owners can submit a testimonial. An admin must
            approve it before it appears here.
          </p>
          <button className="marketing-cta" disabled={busy}>
            {busy ? "Submitting…" : "Send for review"}
          </button>
        </form>
      )}
      {items.length > 0 ? (
        <div className="testimonial-grid">
          {items.map((item) => (
            <article className="testimonial-card" key={item.id}>
              <div
                className="testimonial-stars"
                aria-label={`${item.rating} out of 5 stars`}
              >
                {"★".repeat(item.rating)}
                {"☆".repeat(5 - item.rating)}
              </div>
              <blockquote>“{item.quote}”</blockquote>
              <div>
                <strong>{item.name}</strong>
                {item.business && <small>{item.business}</small>}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="testimonial-empty">
          <span>01</span>
          <p>
            Be the first workspace owner to share how StockHale fits your
            business.
          </p>
        </div>
      )}
    </section>
  );
}
