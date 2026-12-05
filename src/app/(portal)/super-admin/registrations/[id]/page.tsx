import { RegistrationDetail } from "@/components/registrations/registration-detail";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Registration" };

export default async function RegistrationPage({ params }: PageProps<"/super-admin/registrations/[id]">) {
  await requireRole("super_admin");
  return <RegistrationDetail id={(await params).id} basePath="/super-admin/registrations" />;
}
