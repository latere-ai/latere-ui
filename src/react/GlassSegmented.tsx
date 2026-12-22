// GlassSegmented: a segmented control: pick one of a few
// options. Thin-glass track with a highlighted active segment; radiogroup
// semantics with arrow-key roving focus. Controlled through `value` and
// `onChange`.
// Requires `import 'latere-ui/glass'`.
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { SegmentOption } from '../glass/types';
import '../styles/components/glass-segmented.css';
import { cx } from './internal';

export interface GlassSegmentedProps {
  value: string;
  options: SegmentOption[];
  ariaLabel?: string;
  onChange?: (value: string) => void;
}

export function GlassSegmented({ value, options, ariaLabel, onChange }: GlassSegmentedProps) {
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const track = useRef<HTMLDivElement>(null);
  // Where the raised thumb sits, measured from the active segment so it
  // slides to the next one. It is absent until measured, and wherever the
  // layout has no size (a hidden tab, a test), and the active segment then
  // draws the same surface itself.
  const [thumb, setThumb] = useState<{ x: number; width: number }>();
  const active = options.findIndex((o) => o.value === value);
  const labels = options.map((o) => o.label).join('\n');

  useLayoutEffect(() => {
    const measure = () => {
      const button = btns.current[active];
      setThumb((was) => {
        if (!button || !button.offsetWidth) return undefined;
        const next = { x: button.offsetLeft, width: button.offsetWidth };
        return was && was.x === next.x && was.width === next.width ? was : next;
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined' || !track.current) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(track.current);
    return () => observer.disconnect();
  }, [active, labels]);

  // One segment is the Tab stop: the chosen one, or the first when `value`
  // matches none, so the control stays reachable with the keyboard.
  const stop = Math.max(0, options.findIndex((opt) => opt.value === value));

  function select(v: string) {
    if (v !== value) onChange?.(v);
  }

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const n = options.length;
    let next = i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else return;
    e.preventDefault();
    select(options[next].value);
    btns.current[next]?.focus();
  }

  return (
    <div ref={track} className={cx('lu-seg lu-glass-thin', thumb && 'has-thumb')} role="radiogroup" aria-label={ariaLabel}
      style={thumb ? { '--lu-seg-x': `${thumb.x}px`, '--lu-seg-width': `${thumb.width}px` } as CSSProperties : undefined}>
      {thumb && <span className="lu-seg-thumb" aria-hidden="true" />}
      {options.map((opt, i) => (
        <button
          key={opt.value}
          ref={(el) => {
            btns.current[i] = el;
          }}
          type="button"
          role="radio"
          className={cx('lu-seg-item', opt.value === value && 'is-active')}
          aria-checked={opt.value === value}
          tabIndex={i === stop ? 0 : -1}
          onClick={() => select(opt.value)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
