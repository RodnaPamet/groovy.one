import { Hosted } from "@/features/forms/Intake";
export const metadata = {
  title: "Inquiry",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Hosted key={id} id={id} />;
}
