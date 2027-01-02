/** A thin bar for a percentage. The number is always shown beside it. */
export default function Meter({ value }: { value: number }) {
  const share = Math.min(1, Math.max(0, value / 100));
  return (
    <div aria-hidden="true" className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
      <div
        className="h-full origin-left rounded-full bg-gradient-to-r from-electric-blue to-electric-cyan transition-transform duration-700 ease-out"
        style={{ transform: `scaleX(${share})` }}
      />
    </div>
  );
}
