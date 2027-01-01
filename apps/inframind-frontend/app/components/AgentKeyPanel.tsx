"use client";

import { useState } from "react";
import type { AgentKey } from "../lib/api";
import { BACKEND_PUBLIC_URL, useSocketEvent } from "../lib/socket";

/** Works on Ubuntu 22.04 and 24.04 and Debian 12; agent/install.sh suggests the same. */
const INSTALL_NODE =
  "curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -\n" +
  "sudo apt-get install -y nodejs";

/** Shows a new agent key once, with the command that installs the agent. */
export function AgentKeyPanel({ agentKey, onClose }: { agentKey: AgentKey; onClose: () => void }) {
  const [connected, setConnected] = useState(false);
  useSocketEvent("new_metric", (metric) => {
    if (metric.serverId === agentKey.server.id) setConnected(true);
  });

  const install =
    `curl -fsSL ${BACKEND_PUBLIC_URL}/install.sh | \\\n` +
    `  sudo INFRAMIND_URL=${BACKEND_PUBLIC_URL} \\\n` +
    `  INFRAMIND_AGENT_KEY=${agentKey.key} sh`;
  const manual =
    `curl -fsSL ${BACKEND_PUBLIC_URL}/agent.mjs -o inframind-agent.mjs\n` +
    `INFRAMIND_URL=${BACKEND_PUBLIC_URL} \\\n` +
    `  INFRAMIND_AGENT_KEY=${agentKey.key} \\\n` +
    `  node inframind-agent.mjs`;

  return (
    <section aria-label="New agent key" className="glass-card mb-6 p-5 border border-electric-blue/30 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-medium text-slate-200">Connect {agentKey.server.name}</h3>
          <p className="text-sm text-amber-400 mt-1">
            Copy the command now: its key won&apos;t be shown again. Anyone with it can send readings
            for this server.
          </p>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-white text-sm font-medium">
          Done
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-sm text-slate-400">
          Run this on the server. It needs Linux with systemd and Node.js 18.15 or newer, sends a
          test reading, then keeps the agent running after reboots.
        </p>
        <CommandBlock testId="agent-command" command={install} />
      </div>

      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer text-slate-300">
          Node.js missing or too old? Install it first
        </summary>
        <div className="mt-2 space-y-2">
          <p>
            For Ubuntu and Debian. On other systems, see{" "}
            <a
              href="https://nodejs.org/en/download"
              target="_blank"
              rel="noreferrer"
              className="text-electric-blue hover:underline"
            >
              nodejs.org
            </a>
            . Don&apos;t use nvm: it installs Node.js for one user, and the agent&apos;s service
            can&apos;t use that.
          </p>
          <CommandBlock testId="node-command" command={INSTALL_NODE} />
        </div>
      </details>

      <details className="text-sm text-slate-400">
        <summary className="cursor-pointer text-slate-300">
          No systemd, or just trying it out? Run it by hand
        </summary>
        <div className="mt-2 space-y-2">
          <p>This runs until you close the terminal.</p>
          <CommandBlock testId="agent-command-manual" command={manual} />
        </div>
      </details>

      <p role="status" className={`text-sm ${connected ? "text-emerald-400" : "text-slate-500"}`}>
        {connected
          ? "Connected: readings are arriving."
          : "Waiting for the first reading…"}
      </p>
    </section>
  );
}

function CommandBlock({ command, testId }: { command: string; testId: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="space-y-2">
      <pre
        data-testid={testId}
        className="bg-navy-900 border border-white/10 rounded-lg p-4 text-sm text-slate-200 font-mono overflow-x-auto"
      >
        {command}
      </pre>
      <button
        onClick={copy}
        className="bg-electric-blue hover:bg-blue-500 text-white px-4 py-2 text-sm font-medium rounded-lg transition-colors"
      >
        {copied ? "Copied" : "Copy command"}
      </button>
    </div>
  );
}
