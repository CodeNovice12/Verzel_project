import { Ticket } from "lucide-react";

export function Brand({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-display text-xl font-bold ${
        tone === "light" ? "text-white" : "text-ink"
      }`}
    >
      <Ticket className="h-6 w-6 -rotate-12 text-marquee" aria-hidden />
      Verzel Tickets
    </span>
  );
}
