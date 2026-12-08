import type { ElementType, HTMLAttributes, ReactNode, Ref } from 'react'

type Props = HTMLAttributes<HTMLElement> & {
  /** Heading level or element to render. */
  as?: ElementType
  children: ReactNode
  ref?: Ref<HTMLElement>
}

/**
 * Carved-stone lettering with the pulsing glow of the ARRAKIS BATTLESHIP logo. The font,
 * fill and glow live in CSS variables (--carved-*) so every title shares one style.
 * Wrap each visual line in `<CarvedLine>`.
 */
export function CarvedText({ as: Tag = 'h1', className = '', children, ...rest }: Props) {
  return (
    <Tag className={`carved ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  )
}

type LineProps = HTMLAttributes<HTMLSpanElement> & { children: ReactNode }

export function CarvedLine({ className = '', children, ...rest }: LineProps) {
  return (
    <span className={`carved__line ${className}`.trim()} {...rest}>
      {children}
    </span>
  )
}
