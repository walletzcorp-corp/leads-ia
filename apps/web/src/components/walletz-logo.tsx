import { cn } from '@/lib/format';

/* Neural W — mesma marca do Walletz Agent Studio (família de produtos Walletz). */
export function NeuralWMark({ size = 40, className }: { size?: number; className?: string }) {
  const id = `wg-${size}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-ribbon`} x1="0" y1="0" x2="100" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D4AFF" />
          <stop offset="45%" stopColor="#4F6AFF" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <radialGradient id={`${id}-sv`} cx="38%" cy="32%" r="60%"><stop offset="0%" stopColor="#A080FF" /><stop offset="100%" stopColor="#4825CC" /></radialGradient>
        <radialGradient id={`${id}-sm`} cx="38%" cy="32%" r="60%"><stop offset="0%" stopColor="#8070FF" /><stop offset="100%" stopColor="#3820B8" /></radialGradient>
        <radialGradient id={`${id}-sc`} cx="38%" cy="32%" r="60%"><stop offset="0%" stopColor="#60EEFF" /><stop offset="100%" stopColor="#00A0CC" /></radialGradient>
      </defs>
      <path d="M 14,16 L 33,68 L 50,28 L 67,68 L 86,16" stroke={`url(#${id}-ribbon)`} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="14" cy="16" r="11" fill={`url(#${id}-sv)`} />
      <circle cx="33" cy="68" r="6.5" fill={`url(#${id}-sm)`} />
      <circle cx="50" cy="28" r="8" fill={`url(#${id}-sm)`} />
      <circle cx="67" cy="68" r="6.5" fill={`url(#${id}-sm)`} style={{ opacity: 0.85 }} />
      <circle cx="86" cy="16" r="11" fill={`url(#${id}-sc)`} />
    </svg>
  );
}

const SUB = { background: 'linear-gradient(90deg, #6D4AFF, #22D3EE)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' } as const;

export function WalletzLogo({ variant = 'horizontal', size = 36, className }: { variant?: 'horizontal' | 'full'; size?: number; className?: string }) {
  if (variant === 'full') {
    return (
      <div className={cn('flex flex-col items-center gap-2', className)}>
        <NeuralWMark size={size} />
        <div className="flex flex-col items-center leading-none gap-0.5">
          <span className="font-display font-bold tracking-tight text-foreground" style={{ fontSize: size * 0.5 }}>Walletz</span>
          <span className="font-display font-semibold tracking-[0.14em] uppercase" style={{ fontSize: size * 0.26, ...SUB }}>Leads AI</span>
        </div>
      </div>
    );
  }
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <NeuralWMark size={size} />
      <div className="flex flex-col leading-none">
        <span className="font-display font-bold tracking-tight text-foreground" style={{ fontSize: size * 0.45 }}>Walletz</span>
        <span className="font-display font-semibold tracking-[0.12em] uppercase" style={{ fontSize: size * 0.25, ...SUB }}>Leads AI</span>
      </div>
    </div>
  );
}
