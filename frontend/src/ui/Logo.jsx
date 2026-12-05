import dark from './assets/logo-dark.webp';
import light from './assets/logo-light.webp';

const RATIO = 623 / 720; // source artwork

/** Decorative: the "BreathSafe" name is always written next to it. */
export function Logo({ theme, height }) {
  return <img src={theme === 'dark' ? dark : light} alt="" width={Math.round(height * RATIO)} height={height} />;
}
