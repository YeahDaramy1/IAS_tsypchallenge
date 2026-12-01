import { Suspense } from "react";
import Interventions from "@/components/app/Interventions";

// The form defaults to the current time: render it per request, not at prerender.
export default function Page() {
  return (
    <Suspense>
      <Interventions focus="reminders" />
    </Suspense>
  );
}
