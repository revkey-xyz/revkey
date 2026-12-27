import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Finale } from "@/components/home/Finale";
import { Lens } from "@/components/home/Lens";
import { Story } from "@/components/home/Story";
import { Toolbox } from "@/components/home/Toolbox";

/** Without scripts nothing scrolls the chapters into view, so they stand below each other. */
const PLAIN = ".story{height:auto}.stage{position:static;height:auto;overflow:visible}.ch{position:relative;inset:auto;opacity:1;visibility:visible;min-height:100vh}.pager,.stage-gl{display:none}";

export default function Home() {
  return (
    <>
      <noscript><style>{PLAIN}</style></noscript>
      <Header />
      <main>
        <Story />
        <Toolbox />
        <Lens />
        <Finale />
      </main>
      <Footer />
    </>
  );
}
