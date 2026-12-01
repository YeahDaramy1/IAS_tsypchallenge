import { Suspense } from "react";
import Investigation from "@/components/app/Investigation";

// The form defaults to the current time: render it per request, not at prerender.
export default function Page() {
  return (
    <Suspense>
      <Investigation />
    </Suspense>
  );
}
