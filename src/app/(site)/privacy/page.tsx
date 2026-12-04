import { LegalPage } from "@/components/legal-page";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "Privacy Policy", description: "Privacy Policy for FreedomOnWheels Rentals, an RV rental company in San Marcos, California.", path: "/privacy" });

export default function Page() {
  return <LegalPage blockKey="page.privacy" title="Privacy Policy" path="/privacy" />;
}
