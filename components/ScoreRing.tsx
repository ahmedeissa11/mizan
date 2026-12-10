export function ScoreRing({ score, size = 56 }: { score: number; size?: number }) {
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (Math.max(0, Math.min(100, score)) / 100) * circumference;
  const color = score >= 70 ? '#10B981' : score >= 40 ? '#F59E0B' : '#EF4444';
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="4" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x="50%"
        y="50%"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#F5F7F6"
        fontSize={size * 0.32}
        fontWeight="700"
      >
        {score}
      </text>
    </svg>
  );
}

export function VerdictBadge({ verdict }: { verdict: 'pass' | 'fail' | 'review' }) {
  if (verdict === 'pass') {
    return <span className="chip border-mint-500/40 bg-mint-500/10 text-mint-400">ناجح</span>;
  }
  if (verdict === 'review') {
    return <span className="chip border-amber-400/40 bg-amber-400/10 text-amber-200">مراجعة بشرية</span>;
  }
  return <span className="chip border-red-500/40 bg-red-500/10 text-red-300">راسب</span>;
}

const SEVERITY_STYLE: Record<string, string> = {
  critical: 'border-red-500/40 bg-red-500/10 text-red-300',
  major: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  minor: 'border-white/15 bg-white/5 text-sand-300',
  info: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
};

export function SeverityChip({ severity, children }: { severity: string; children: React.ReactNode }) {
  return <span className={`chip ${SEVERITY_STYLE[severity] || SEVERITY_STYLE.minor}`}>{children}</span>;
}
