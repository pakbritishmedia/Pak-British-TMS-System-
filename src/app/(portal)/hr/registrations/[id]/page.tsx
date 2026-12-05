import { RegistrationDetail } from "@/components/registrations/registration-detail";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Registration" };

export default async function RegistrationPage({ params }: PageProps<"/hr/registrations/[id]">) {
  await requireRole("hr");
  return <RegistrationDetail id={(await params).id} basePath="/hr/registrations" />;
}
