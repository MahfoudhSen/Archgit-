import { JetBrains_Mono, Lora } from "next/font/google";

import { LandingPage } from "@/components/landing/landing-page";

const lora = Lora({ subsets: ["latin"], weight: "400", variable: "--font-lora" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: "500", variable: "--font-jetbrains-mono" });

export default function Page() {
  return <LandingPage fontClassName={`${lora.variable} ${mono.variable}`} />;
}
