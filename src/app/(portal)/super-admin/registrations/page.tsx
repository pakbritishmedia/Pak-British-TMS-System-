import { RegistrationList } from "@/components/registrations/registration-list";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Registrations" };

export default async function Registrations({ searchParams }: PageProps<"/super-admin/registrations">) {
  await requireRole("super_admin");
  return <RegistrationList basePath="/super-admin/registrations" searchParams={await searchParams} />;
}
