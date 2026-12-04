import { LegalPage } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "Rental Policies", description: "Rental Policies for FreedomOnWheels Rentals, an RV rental company in San Marcos, California.", path: "/policies" });

export default function Page() {
  return <LegalPage blockKey="page.policies" title="Rental Policies" path="/policies" />;
}
