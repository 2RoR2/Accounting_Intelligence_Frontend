import { notFound } from "next/navigation";
import { MascotGallery } from "@/components/mascot/mascot-gallery";

export const metadata = { title: "Mascot preview", robots: { index: false } };
// Production builds render the app's not-found page here. (The root loading.tsx streams every route, so like any
// notFound() in this app the HTTP status stays 200; nothing from the gallery is rendered.)

/** Development builds only: `npm run dev`, then open /dev/mascot (add ?still=1 for the static poses). */
export default async function MascotPreviewPage({ searchParams }: { searchParams: Promise<{ still?: string; only?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const params = await searchParams;
  return <MascotGallery still={params.still === "1"} only={params.only} />;
}
