import Link from "next/link";
import type { Server } from "../lib/api";
import { SERVER_STATUS } from "../lib/status";
import Meter from "./Meter";

interface ServerStatusGridProps {
  servers: Server[];
  isLoading?: boolean;
}

export default function ServerStatusGrid({ servers, isLoading }: ServerStatusGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="glass-card p-5 animate-pulse h-32">
            <div className="flex justify-between items-center mb-4">
              <div className="h-5 bg-white/10 rounded w-1/2"></div>
              <div className="h-6 w-16 bg-white/10 rounded-full"></div>
            </div>
            <div className="h-3 bg-white/10 rounded w-1/3 mb-4"></div>
            <div className="flex gap-4">
              <div className="h-8 bg-white/10 rounded w-full"></div>
              <div className="h-8 bg-white/10 rounded w-full"></div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="enter-each grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
      {servers.length === 0 && (
        <p className="text-slate-500 col-span-full">No servers are being tracked yet.</p>
      )}
      {servers.map((server) => {
        const latestMetric = server.metrics?.[0];
        
        const status = SERVER_STATUS[server.status];

        return (
          <Link key={server.id} href={`/metrics?server=${server.id}`} className="glass-card lift block min-w-0 p-5 group">
            <div className="flex justify-between items-start gap-2 mb-1">
              <h3 className="min-w-0 break-words font-semibold text-slate-100 group-hover:text-electric-blue transition-colors">{server.name}</h3>
              <div className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium border flex items-center gap-1.5 ${status.badge}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`}></span>
                {status.label}
              </div>
            </div>
            <p className="text-xs text-slate-400 mb-4 font-mono break-all">{server.hostName}</p>
            
            <div className="grid grid-cols-2 gap-3 mt-auto">
              <div className="bg-navy-900/50 rounded-lg p-2 border border-white/5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider mb-1">CPU</p>
                <p className="font-medium text-sm text-slate-200">
                  {latestMetric ? `${latestMetric.cpuUsage.toFixed(1)}%` : '—'}
                </p>
                {latestMetric && <Meter value={latestMetric.cpuUsage} />}
              </div>
              <div className="bg-navy-900/50 rounded-lg p-2 border border-white/5">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider mb-1">Memory</p>
                <p className="font-medium text-sm text-slate-200">
                  {latestMetric ? `${latestMetric.memoryUsage.toFixed(1)}%` : '—'}
                </p>
                {latestMetric && <Meter value={latestMetric.memoryUsage} />}
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
