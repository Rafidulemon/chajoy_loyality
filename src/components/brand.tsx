import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/cn';

/**
 * Full ChaJoy logo: the penguin and the wordmark. Light mode uses black lettering and dark mode white, both rebuilt from
 * the lime brand logo so the letters read on any background (the lime letters disappear on the app's pale green).
 */
export function BrandLogo({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn('inline-flex shrink-0 items-center', className)} aria-label="ChaJoy">
      <Image src="/brand/chajoy-logo-ink.png" alt="" width={541} height={160} priority className="h-10 w-auto dark:hidden md:h-11" />
      <Image src="/brand/chajoy-logo-white.png" alt="" width={541} height={160} priority className="hidden h-10 w-auto dark:block md:h-11" />
    </Link>
  );
}

/** Round badge logo, used as the app icon and for small marks. */
export function BrandIcon({ size = 40, className }: { size?: number; className?: string }) {
  return <Image src="/brand/chajoy-icon.png" alt="ChaJoy" width={size} height={size} className={className} />;
}

/** The ChaJoy penguin on its own, for illustrations and empty states. Decorative: the text next to it says what matters. */
export function BrandPenguin({ size = 96, className, priority = false }: { size?: number; className?: string; priority?: boolean }) {
  return <Image src="/brand/chajoy-penguin.png" alt="" width={Math.round((size * 374) / 480)} height={size} priority={priority} className={cn('select-none', className)} />;
}
