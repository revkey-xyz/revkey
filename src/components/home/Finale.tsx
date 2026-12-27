import Link from "next/link";
import { Ring } from "@/components/Ring";
import { APP } from "@/config/nav";
import { FINALE } from "@/scene/poses";

export function Finale() {
  return (
    <section className="finale" aria-labelledby="finale-title">
      <div className="finale-pin">
        <Ring poses={FINALE} className="finale-gl" />
        <div className="ch-mid">
          <h2 id="finale-title">Scan. Revoke. <span className="hot">Relax.</span></h2>
          <Link href={APP.href} className="pill pill-light">{APP.label}</Link>
        </div>
      </div>
    </section>
  );
}
