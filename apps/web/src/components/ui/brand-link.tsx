import type { ComponentProps } from 'react';

/** Nazwa gry w pasku strony. Zwykły `<a>`, bo prowadzi też do miejsca na tej samej stronie. */
export function BrandLink({ className = '', ...rest }: ComponentProps<'a'> & { href: string }) {
  return <a {...rest} className={`ui-brand-link ${className}`} />;
}
