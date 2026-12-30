// apps/admin/src/components/NavLink.js
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function NavLink({ href, also, children }) {
  const pathname = usePathname();
  const current = pathname === href || (also && pathname.startsWith(also));
  return (
    <Link href={href} aria-current={current ? 'page' : undefined}>
      {children}
    </Link>
  );
}
