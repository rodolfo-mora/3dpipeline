import type { ReactNode } from 'react'

interface TooltipProps {
  text: string
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  side?: 'bottom' | 'left'
  disabled?: boolean
  className?: string
}

export function Tooltip({
  text,
  children,
  align = 'center',
  side = 'bottom',
  disabled = false,
  className = '',
}: TooltipProps) {
  const position =
    side === 'left'
      ? 'right-[calc(100%+6px)] top-1/2 -translate-y-1/2'
      : `top-[calc(100%+6px)] ${align === 'end' ? 'right-0' : align === 'start' ? 'left-0' : 'left-1/2 -translate-x-1/2'}`

  return (
    <span className={`group/tooltip relative inline-flex max-w-full ${className}`.trim()}>
      {children}
      {!disabled && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-[70] w-max max-w-[220px] rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1 text-center font-mono text-[10px] leading-snug text-[var(--theme-text)] opacity-0 shadow-xl transition-opacity duration-150 group-hover/tooltip:delay-300 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 ${position}`}
        >
          {text}
        </span>
      )}
    </span>
  )
}
