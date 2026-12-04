import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

function prefersReducedMotion() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function usePageEntrance(depKey) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion() || !containerRef.current) return;

    const ctx = gsap.context(() => {
      const targets = containerRef.current?.querySelectorAll('[data-animate="card"]');
      if (targets && targets.length > 0) {
        gsap.fromTo(
          targets,
          { y: 14, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.42,
            stagger: 0.05,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          }
        );
      }
    }, containerRef);

    return () => ctx.revert();
  }, [depKey]);

  return containerRef;
}

export function useScrollRevealList(depKey) {
  const listRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion() || !listRef.current) return;

    const ctx = gsap.context(() => {
      const rows = listRef.current?.querySelectorAll('[data-animate="row"]');
      if (rows && rows.length > 0) {
        gsap.fromTo(
          rows,
          { y: 10, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.35,
            stagger: 0.03,
            ease: 'power2.out',
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: listRef.current,
              start: 'top 92%',
              once: true,
            },
          }
        );
      }
    }, listRef);

    return () => ctx.revert();
  }, [depKey]);

  return listRef;
}
