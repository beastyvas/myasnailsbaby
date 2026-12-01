import "@/styles/globals.css";
import { Toaster } from "react-hot-toast";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { beforeSend } from "@/utils/analytics";

export default function App({ Component, pageProps }) {
  return (
    <div className="bg-myaPink text-myaText font-outfit min-h-screen">
      <Toaster position="bottom-center" reverseOrder={false} />
      <Component {...pageProps} />
      <Analytics beforeSend={beforeSend} />
      <SpeedInsights />
    </div>
  );
}
