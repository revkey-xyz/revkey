import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Ring } from "@/components/Ring";
import { INNER } from "@/scene/poses";

export default function NotFound() {
  return (
    <>
      <Header />
      <main>
        <div className="page-head">
          <Ring poses={INNER} className="page-gl" />
          <div><h1>No lock <span className="hot">fits here</span></h1><p className="lead">This page does not exist. The link may be old or mistyped.</p><Link href="/" className="pill pill-light">Back to the start</Link></div>
        </div>
      </main>
      <Footer />
    </>
  );
}
