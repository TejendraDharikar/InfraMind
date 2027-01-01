/** What the home page, search engines and link previews say about the site. */
export const SITE = {
  name: "Inframind",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://inframind.tejendradharikar.com.np",
  title: "Server monitoring and alerts for small teams",
  description:
    "See CPU, memory, disk and network of all your Linux servers on one live dashboard, and get a Slack or Discord message when one is in trouble. Set up with one command.",
  /** Same as navy-900 in tailwind.config.ts. */
  color: "#0f172a",
};
