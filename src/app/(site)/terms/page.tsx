import { LegalPage } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "Terms and Conditions", description: "Terms and Conditions for FreedomOnWheels Rentals, an RV rental company in San Marcos, California.", path: "/terms" });

export default function Page() {
  return <LegalPage blockKey="page.terms" title="Terms and Conditions" path="/terms" />;
}
