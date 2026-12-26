import Link from "next/link";

const STEPS = [
  {
    title: "Add a server",
    text: "On the Servers page, choose + Add Server and give it a name and host.",
  },
  {
    title: "Connect its agent",
    text: "Choose Connect agent and run the command it shows on that server. Readings arrive within seconds.",
  },
  {
    title: "Get alerts where you work",
    text: "Under Settings, an admin can add a Slack or Discord webhook and send a test message.",
  },
];

/** Shown on the dashboard until the organisation has its first server. */
export default function GettingStarted({ canEdit }: { canEdit: boolean }) {
  return (
    <section aria-labelledby="getting-started" className="glass-card p-6 mb-8">
      <h2 id="getting-started" className="text-lg font-semibold text-white">
        Connect your first server
      </h2>
      {canEdit ? (
        <>
          <ol className="mt-4 space-y-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-electric-blue/20 text-electric-blue text-sm font-medium flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <p className="font-medium text-slate-200">{step.title}</p>
                  <p className="text-sm text-slate-400">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link
            href="/servers"
            className="inline-block mt-5 bg-electric-blue hover:bg-blue-500 text-white px-5 py-2.5 text-sm font-medium rounded-lg transition-colors"
          >
            Go to Servers
          </Link>
        </>
      ) : (
        <p className="text-sm text-slate-400 mt-1">
          This organisation has no servers yet. Your role is view-only, so ask an admin to add one.
        </p>
      )}
    </section>
  );
}
