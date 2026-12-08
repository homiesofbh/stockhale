"use client";

import type { AdminTestimonialDto } from "@/lib/dto/admin.dto";
import type { AdminTone } from "./admin-format";

function StatusBadge({ tone, children }: { tone: AdminTone; children: React.ReactNode }) {
  const className = tone === "neutral" ? "badge" : `badge ${tone}`;
  return <span className={className}>{children}</span>;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span
      className="admin-stars"
      role="img"
      aria-label={`${rating} out of 5 stars`}
    >
      {"★".repeat(rating)}
      {"☆".repeat(Math.max(0, 5 - rating))}
    </span>
  );
}

export function AdminTestimonialsSection({
  testimonials,
  pendingCount,
  reviewsError,
  busyId,
  onReview,
}: {
  testimonials: AdminTestimonialDto[];
  pendingCount: number;
  reviewsError: string;
  busyId: string;
  onReview: (id: string, status: "approved" | "denied") => void;
}) {
  return (
    <section className="admin-block" aria-labelledby="admin-reviews-title">
      <header className="admin-block-head">
        <div>
          <span className="eyebrow">TESTIMONIALS</span>
          <h2 id="admin-reviews-title">Owner submissions</h2>
          <p>Approve submissions to publish them, or deny them.</p>
        </div>
        {pendingCount > 0 && (
          <StatusBadge tone="amber">{pendingCount} pending</StatusBadge>
        )}
      </header>

      {reviewsError && (
        <div className="error-banner" role="alert">
          {reviewsError}
        </div>
      )}

      {!reviewsError && testimonials.length === 0 ? (
        <p className="admin-empty">No testimonials submitted.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table admin-table-reviews">
            <thead>
              <tr>
                <th scope="col">Workspace / owner</th>
                <th scope="col">Testimonial</th>
                <th scope="col">Status</th>
                <th scope="col">Review</th>
              </tr>
            </thead>
            <tbody>
              {testimonials.map((t) => {
                const pending = t.status === "pending";
                const tone: AdminTone =
                  t.status === "approved"
                    ? "green"
                    : pending
                      ? "amber"
                      : "neutral";

                return (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.workspaceName}</strong>
                      <small>
                        {t.name} · {t.ownerEmail}
                      </small>
                      {t.business && <small>{t.business}</small>}
                    </td>
                    <td>
                      <Stars rating={t.rating} />
                      <p className="admin-quote">{t.quote}</p>
                    </td>
                    <td>
                      <StatusBadge tone={tone}>{t.status}</StatusBadge>
                    </td>
                    <td>
                      {pending ? (
                        <div className="admin-actions">
                          <button
                            type="button"
                            className="primary"
                            disabled={busyId === t.id}
                            onClick={() => onReview(t.id, "approved")}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={busyId === t.id}
                            onClick={() => onReview(t.id, "denied")}
                          >
                            Deny
                          </button>
                        </div>
                      ) : (
                        <span className="muted">Reviewed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
