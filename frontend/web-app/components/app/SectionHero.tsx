import type { ReactNode } from "react";

/** Page title for assistive technology only: the app shows no banner, the top bar's breadcrumb names the page. */
export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="sr-only">{children}</h1>;
}
