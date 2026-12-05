import { RegistrationList } from "@/components/registrations/registration-list";
import { requireRole } from "@/lib/auth/context";

export const metadata = { title: "Registrations" };

export default async function Registrations({ searchParams }: PageProps<"/hr/registrations">) {
  await requireRole("hr");
  return <RegistrationList basePath="/hr/registrations" searchParams={await searchParams} />;
}
