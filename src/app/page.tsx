import { redirect } from "next/navigation";

// The marketing site lives in perceptric/claritia-site (tryclaritia.com). The app opens on Forms.
export default function Home() {
  redirect("/emails/campaigns");
}
