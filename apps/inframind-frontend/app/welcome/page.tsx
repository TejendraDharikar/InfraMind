import type { Metadata } from "next";
import { getImageProps } from "next/image";
import Link from "next/link";
import { SITE } from "../lib/site";
import dashboardPhone from "./dashboard-phone.webp";
import dashboard from "./dashboard.webp";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const FEATURES = [
  {
    title: "Every server on one page",
    text: "CPU, memory, disk and network of all your servers, updated live. Group them into projects, one per customer or app.",
  },
  {
    title: "Alerts where you already are",
    text: "Get a message in Slack or Discord, or on your own endpoint, when a server is in trouble, and another when it's over.",
  },
  {
    title: "Fewer false alarms",
    text: "A short spike stays quiet: usage has to stay high for a minute. One problem is one alert, and it closes itself once things are normal.",
  },
  {
    title: "Knows what's normal for each server",
    text: "After three days it warns you when a server uses far more than it usually does, even while that is still below your limits.",
  },
  {
    title: "Tells you when a server goes silent",
    text: "If a server stops reporting for three minutes, it's marked offline and your team is told.",
  },
  {
    title: "Made for teams",
    text: "Everyone gets their own account and role, from view-only to admin. Keep customers apart in separate organisations.",
  },
];

const STEPS = [
  { title: "Create an account", text: "You get your own workspace. No card needed." },
  { title: "Add a server", text: "Give it a name, and Inframind shows you one command." },
  {
    title: "Run the command on it",
    text: "It installs a small agent that starts again after reboots. Readings arrive within seconds.",
  },
];

const QUESTIONS = [
  {
    question: "What does it cost?",
    answer: "Nothing at the moment. Inframind is in a free trial with its first teams.",
  },
  {
    question: "Which servers does it work on?",
    answer:
      "Linux servers with systemd and Node.js 18.15 or newer. The installer is tested on Ubuntu 22.04 and 24.04 and on Debian 12, and tells you how to add Node.js if it's missing.",
  },
  {
    question: "What does the agent send?",
    answer:
      "Four numbers a minute: how much CPU, memory, disk and network the server uses, in percent. It doesn't read your files or logs, and it can't be used to control your server.",
  },
  {
    question: "Do I have to open a port?",
    answer: "No. The agent only makes outgoing HTTPS requests.",
  },
  {
    question: "How long are readings kept?",
    answer: "30 days. You can look back over the last hour, day, week or month, with averages and peaks.",
  },
  {
    question: "Can I delete my data?",
    answer: "Yes, yourself and at any time: a server, a whole organisation or your account, under Settings.",
  },
];

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE.name,
  url: `${SITE.url}/`,
  description: SITE.description,
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Linux (agent), any browser (dashboard)",
  offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
};

const primary =
  "inline-block rounded-lg bg-blue-600 px-6 py-3 text-center font-semibold text-white transition-colors hover:bg-blue-500";

const picture = {
  alt: "The Inframind dashboard: number of servers, open alerts, a usage chart and the latest alerts",
  fetchPriority: "high" as const,
  loading: "eager" as const,
};
const { props: wide } = getImageProps({
  ...picture,
  src: dashboard,
  sizes: "(min-width: 1152px) 1088px, 100vw",
});
const { props: narrow } = getImageProps({ ...picture, src: dashboardPhone, sizes: "100vw" });

/** The public home page, shown at / to visitors who aren't signed in (see middleware.ts). */
export default function WelcomePage() {
  return (
    <div className="flex-1 bg-navy-900 text-slate-300">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />

      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <span className="text-xl font-bold tracking-wide text-gradient">{SITE.name}</span>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm font-medium sm:gap-3">
          <a href="#features" className="hidden px-3 py-2 hover:text-white sm:block">
            Features
          </a>
          <a href="#questions" className="hidden px-3 py-2 hover:text-white sm:block">
            Questions
          </a>
          <Link href="/login" className="px-3 py-2 hover:text-white">
            Sign in
          </Link>
          <Link
            href="/register"
            className="rounded-lg border border-white/15 px-4 py-2 text-white transition-colors hover:bg-white/5"
          >
            Sign up
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-8 sm:pt-20">
          <h1 className="max-w-3xl text-4xl font-bold leading-tight text-white sm:text-5xl">
            Know your server is in trouble before your customers do
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-400">
            Inframind watches your Linux servers and shows them all on one live dashboard. When one runs
            hot or goes silent, your team gets a message in Slack or Discord.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <Link href="/register" className={primary}>
              Create a free account
            </Link>
            <p className="text-sm text-slate-400">Free during the trial. No card needed.</p>
          </div>
          {/* A phone gets a picture of the phone layout, which it can show at a readable size. */}
          <picture>
            <source media="(min-width: 640px)" srcSet={wide.srcSet} sizes={wide.sizes} width={wide.width} height={wide.height} />
            <img
              {...narrow}
              alt={narrow.alt}
              className="mt-12 h-auto w-full rounded-xl border border-white/10 shadow-2xl"
            />
          </picture>
          <p className="mt-3 text-sm text-slate-500">The dashboard, with example servers.</p>
        </section>

        <section aria-labelledby="how" className="border-y border-white/5 bg-navy-800/30">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 id="how" className="text-2xl font-bold text-white sm:text-3xl">
              Set up in three steps
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-electric-blue/20 font-semibold text-blue-300">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 font-semibold text-white">{step.title}</h3>
                  <p className="mt-1 text-slate-400">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
          <h2 id="features-title" className="text-2xl font-bold text-white sm:text-3xl">
            What you get
          </h2>
          <ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <h3 className="font-semibold text-white">{feature.title}</h3>
                <p className="mt-1 text-slate-400">{feature.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="questions" aria-labelledby="questions-title" className="border-t border-white/5">
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
            <h2 id="questions-title" className="text-2xl font-bold text-white sm:text-3xl">
              Questions
            </h2>
            <dl className="mt-8 space-y-6">
              {QUESTIONS.map(({ question, answer }) => (
                <div key={question}>
                  <dt className="font-semibold text-white">{question}</dt>
                  <dd className="mt-1 text-slate-400">{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t border-white/5 bg-navy-800/30">
          <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-8">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">Connect your first server today</h2>
            <Link href="/register" className={`${primary} mt-6`}>
              Create a free account
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-slate-400 sm:px-8">
          <span>Inframind, server monitoring for small teams</span>
          <nav aria-label="Footer" className="flex gap-6">
            <Link href="/login" className="hover:text-white">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-white">
              Create an account
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
