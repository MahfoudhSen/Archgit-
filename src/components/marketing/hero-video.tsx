"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A real recording of ArchGit mapping its own code. It rises into view when
 * scrolled to, plays silently while on screen and pauses when it leaves.
 * People who ask for reduced motion see a still frame instead.
 */
export function HeroVideo() {
  const frame = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = frame.current;
    const player = video.current;
    if (!element || !player) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) setVisible(true);
        if (entry.isIntersecting && !reduce.matches) void player.play().catch(() => {});
        else player.pause();
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <figure ref={frame} data-visible={visible} className="vp-scroll-in mx-auto w-full max-w-4xl min-w-0">
      <div className="bg-card overflow-hidden rounded-xl border shadow-2xl shadow-black/40">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <span className="flex gap-1.5" aria-hidden>
            <span className="size-2.5 rounded-full bg-[#ff5f57]" />
            <span className="size-2.5 rounded-full bg-[#febc2e]" />
            <span className="size-2.5 rounded-full bg-[#28c840]" />
          </span>
          <span className="bg-muted text-muted-foreground mx-auto rounded-md px-3 py-0.5 font-mono text-xs">archgit.com</span>
          <span className="w-[42px]" aria-hidden />
        </div>
        <video
          ref={video}
          className="block aspect-[754/680] w-full"
          width={754}
          height={680}
          poster="/hero/archgit-map-poster.jpg"
          muted
          loop
          playsInline
          preload="metadata"
          aria-label="ArchGit's map of its own code. Pointing at the Settings page lights up every part it uses, from the API down to the database."
        >
          <source src="/hero/archgit-map.webm" type="video/webm" />
          <source src="/hero/archgit-map.mp4" type="video/mp4" />
        </video>
      </div>
      <figcaption className="text-muted-foreground mt-3 text-center text-sm">ArchGit mapping its own code. Every arrow comes from a real import.</figcaption>
    </figure>
  );
}
