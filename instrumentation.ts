export async function register() {
  // Keep NEXT_RUNTIME inline so Next.js eliminates Node-only imports from the Edge bundle.
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    !process.env.VERCEL &&
    process.env.RESEND_API_KEY &&
    process.env.RESEND_FROM
  ) {
    const { deliverEmails } = await import("./services/email.service");
    // Serverless deployments drain the durable outbox through API activity.
    const timer = setInterval(() => {
      void deliverEmails().catch(() => {});
    }, 30000);
    timer.unref();
  }
}
