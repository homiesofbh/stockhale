import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Mail, MessageCircle, Sparkles } from "lucide-react";
import { CONTACT_LINKS, ROUTES } from "@/lib/config/routes";
import { MarketingFrame } from "./landing-page";

export function AboutPage() {
  return (
    <MarketingFrame>
      <main className="story-page">
        <section className="story-hero">
          <span className="section-eyebrow">OUR STORY</span>
          <h1>
            Retail software built around
            <br />
            <em>the way independent stores work.</em>
          </h1>
          <p>
            StockHale is built for the people who open the doors, know their
            customers, and keep the details moving.
          </p>
          <span className="story-hero-mark">s.</span>
        </section>
        <section className="story-intro">
          <div className="story-side-label">WHY STOCKHALE EXISTS</div>
          <div>
            <p className="story-lead">
              Running a shop asks you to hold a lot in your head at once: what
              arrived, what sold, who owes what, and what needs attention next.
            </p>
            <p>
              We made StockHale to give those moving parts a shared home.
              Inventory, billing, purchases, payments, accounts, and reports
              stay connected so a small team can spend less time piecing the day
              together.
            </p>
            <p>
              The result should feel calm and practical: clear enough to trust,
              quick enough to use during a busy afternoon, and thoughtful enough
              to grow with the business.
            </p>
          </div>
        </section>
        <section className="story-principles">
          <div>
            <span className="section-eyebrow">WHAT WE BELIEVE</span>
            <h2>
              Useful beats
              <br />
              <em>impressive.</em>
            </h2>
          </div>
          <div className="story-principle-grid">
            <article>
              <span>01</span>
              <h3>Make the next step obvious</h3>
              <p>
                Every screen should help you decide what to do next, without
                making you learn a new language.
              </p>
            </article>
            <article>
              <span>02</span>
              <h3>Respect the real record</h3>
              <p>
                Dates, amounts, stock, and balances matter. Good software helps
                you keep them honest.
              </p>
            </article>
            <article>
              <span>03</span>
              <h3>Build for ordinary days</h3>
              <p>
                The best tool is the one your team can pick up quickly and use
                when the counter is busy.
              </p>
            </article>
            <article>
              <span>04</span>
              <h3>Leave room to grow</h3>
              <p>
                Start with one store and a small catalog. Keep the same clear
                view as the work gets bigger.
              </p>
            </article>
          </div>
        </section>
        <section className="story-bridge">
          <div>
            <span className="section-eyebrow">BUILT WITH BRIDGE HOMIES</span>
            <h2>
              Good tools should
              <br />
              <em>feel human.</em>
            </h2>
          </div>
          <div>
            <p>
              StockHale is made by Bridge Homies, a product team interested in
              the useful details: the quick lookup, the accurate balance, the
              report that answers a question before it becomes a problem.
            </p>
            <Link className="text-link" href={ROUTES.contactUs}>
              Talk to our team <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>
    </MarketingFrame>
  );
}

export function ContactPage() {
  return (
    <MarketingFrame>
      <main className="contact-page">
        <section className="contact-hero">
          <div>
            <span className="section-eyebrow">SAY HELLO</span>
            <h1>
              Let’s make the
              <br />
              <em>next day easier.</em>
            </h1>
            <p>
              Tell us what you’re working on, what you need help with, or what
              would make StockHale fit your store better.
            </p>
          </div>
          <div className="contact-orb">
            <MessageCircle size={30} />
            <span>We read every note.</span>
          </div>
        </section>
        <section className="contact-layout">
          <form
            className="contact-form"
            action={CONTACT_LINKS.supportEmail}
            method="post"
            encType="text/plain"
          >
            <div className="contact-form-head">
              <span className="section-eyebrow">SEND A MESSAGE</span>
              <h2>How can we help?</h2>
            </div>
            <label>
              <span>Your name</span>
              <input name="name" placeholder="Your name" required />
            </label>
            <label>
              <span>Work email</span>
              <input
                type="email"
                name="email"
                placeholder="you@yourstore.com"
                required
              />
            </label>
            <label>
              <span>What’s on your mind?</span>
              <textarea
                name="message"
                placeholder="Tell us a little about your store or question..."
                required
              />
            </label>
            <button className="marketing-cta" type="submit">
              Send your message <ArrowUpRight size={17} />
            </button>
          </form>
          <aside className="contact-aside">
            <div className="contact-channel">
              <span className="contact-icon">
                <Mail size={18} />
              </span>
              <div>
                <span>Email us</span>
                <a href={CONTACT_LINKS.supportEmail}>hello@stockhale.app</a>
              </div>
            </div>
            <div className="contact-channel">
              <span className="contact-icon">
                <Sparkles size={18} />
              </span>
              <div>
                <span>Good to know</span>
                <p>We usually reply within one business day.</p>
              </div>
            </div>
            <div className="contact-checks">
              <b>
                <Check size={15} /> Product questions
              </b>
              <b>
                <Check size={15} /> Workspace support
              </b>
              <b>
                <Check size={15} /> Partnership ideas
              </b>
            </div>
          </aside>
        </section>
      </main>
    </MarketingFrame>
  );
}
