import { requireAdmin } from "@/lib/auth";
import { AdminPage } from "../_ui";
import { MoreMenu } from "../nav";
export default async function More() { await requireAdmin(); return <AdminPage title="Menu"><MoreMenu /></AdminPage>; }
