import { useState, useEffect } from "react";

function HeroSlider({ images, interval = 5000, children }) {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused]   = useState(false);

  // Respect people who've asked their device for less motion:
  // they get the first image and no automatic changes
  const [reduceMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  // Each slide schedules the next one. Including `current` in the
  // dependencies means clicking a dot restarts the timer, so the
  // slide never changes a split second after you picked it.
  useEffect(() => {
    if (paused || reduceMotion || images.length < 2) return;

    const timer = setTimeout(() => {
      setCurrent((c) => (c + 1) % images.length);
    }, interval);

    return () => clearTimeout(timer);
  }, [current, paused, reduceMotion, images.length, interval]);

  return (
    <div
      className="hero-slider container-fluid text-center"
      // Pause on mouse hover only. Touch screens also fire "hover" on tap
      // and keep it stuck, which would freeze the slider on phones.
      onPointerEnter={(e) => e.pointerType === "mouse" && setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="hero-slides" aria-hidden="true">
        {images.map((src, i) => (
          <div
            key={src}
            className={`hero-slide ${i === current ? "active" : ""}`}
            style={{ backgroundImage: `url(${src})` }}
          />
        ))}
      </div>

      <div className="hero-content container">{children}</div>

      {images.length > 1 && (
        <div className="hero-dots">
          {images.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`hero-dot ${i === current ? "active" : ""}`}
              onClick={() => setCurrent(i)}
              aria-label={`Show slide ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default HeroSlider;