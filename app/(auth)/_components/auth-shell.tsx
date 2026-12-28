import Link from "next/link";
import type { ReactNode } from "react";
import { DemoVisual } from "@/components/marketing/demo-visual";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

/**
 * Split-screen auth frame: form on one side, demo visual and plain
 * benefits on the other. On phones the demo collapses to a short banner
 * so the form stays first and usable.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="rw-hero-bg flex flex-1 flex-col">
      <header className="mx-auto flex min-h-16 w-full max-w-6xl items-center gap-3 px-4 py-2 sm:px-6">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-control">
          <Logo size={32} />
          <span className="font-heading text-xl font-semibold">ReelWright</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-control px-3 font-medium text-muted hover:bg-accent-soft hover:text-accent-soft-text"
          >
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:py-12">
        <div className="rw-rise order-2 lg:order-1">
          <div className="hidden lg:block">
            <DemoVisual compact />
            <p className="mt-4 text-center text-sm text-muted">
              Demo preview. Numbers are sample data, not customer results.
            </p>
          </div>
          <ul className="mt-6 flex flex-col gap-2.5 lg:mt-8">
            {[
              "One character, a linked 14-day story",
              "Your own RunPod or PC — you control the cost",
              "You approve every video before it can post",
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-muted">
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-pill bg-success-soft font-semibold text-success-text"
                >
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rw-rise order-1 mx-auto w-full max-w-md lg:order-2">{children}</div>
      </main>
    </div>
  );
}
