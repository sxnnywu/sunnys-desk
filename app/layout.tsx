import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/caveat";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/playfair-display/wght-italic.css";
import "@fontsource/dm-serif-display/latin.css";
import "@fontsource/dm-serif-display/latin-italic.css";
import "@fontsource-variable/lora";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource/space-mono/latin.css";
import "@fontsource-variable/bricolage-grotesque";
import "./globals.css";
import "./themes.css";
import "./layouts.css";
import "./calendarLayout.css";
import "./notebook.css";
import "./timeline.css";
import "./weekboard.css";
import "./focus.css";
import "./gallery.css";
import "./timelineStudio.css";
import "./timelineContinuous.css";
import "./timelineSplit.css";
import "./motion.css";

export const metadata: Metadata = {
  title: "Sunny’s Desk",
  description: "A little place for your day, week, and everything in between.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
