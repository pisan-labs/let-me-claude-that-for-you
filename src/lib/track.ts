/**
 * App events for the HintWise cookieless analytics (hw-events.js). Never
 * pass what someone typed: only fixed words like the tone or the source.
 */
type Props = Record<string, string | number | boolean>;

interface HintwiseGlobal {
  track?: (name: string, props?: Props) => void;
}

export function track(name: string, props?: Props): void {
  try {
    (window as unknown as { hintwise?: HintwiseGlobal }).hintwise?.track?.(name, props);
  } catch {
    // analytics must never break the page
  }
}
