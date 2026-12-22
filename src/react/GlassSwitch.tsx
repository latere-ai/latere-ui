import '../styles/components/glass-switch.css';
import { cx } from './internal';

export interface GlassSwitchProps {
  value: boolean;
  /** The words shown after the track, which also name the switch. */
  label?: string;
  /** The switch's name where its words are elsewhere, as in a form row. */
  ariaLabel?: string;
  disabled?: boolean;
  onChange?: (value: boolean) => void;
}

export function GlassSwitch({ value, label, ariaLabel, disabled = false, onChange }: GlassSwitchProps) {
  return <button type="button" role="switch" className={cx('lu-switch', value && 'is-on')}
    aria-checked={value} aria-label={ariaLabel ?? label} disabled={disabled} onClick={() => onChange?.(!value)}>
    <span className={cx('lu-switch-track', !value && 'lu-glass-ultrathin')}>
      <span className="lu-switch-thumb" />
    </span>
    {label && <span className="lu-switch-label">{label}</span>}
  </button>;
}
