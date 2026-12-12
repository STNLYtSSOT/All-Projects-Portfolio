import { Delete } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { forwardRef, useImperativeHandle, useRef } from 'react';

interface Props {
  value: string;
  onChange: (v: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (v: string) => void;
  length?: number;
  label: string;
  /** Show the digits (2FA codes) instead of dots (PINs). */
  reveal?: boolean;
  keypad?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
}

/**
 * A real numeric input (works with keyboards, password managers and screen readers)
 * drawn as six boxes, with an optional on-screen keypad for touch screens at the desk.
 */
export const PinInput = forwardRef<HTMLInputElement, Props>(function PinInput(
  { value, onChange, onComplete, length = 6, label, reveal = false, keypad = false, invalid = false, disabled = false, id },
  ref,
) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current as HTMLInputElement);
  const reduce = useReducedMotion();

  const set = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  };

  return (
    <div>
      <motion.div
        animate={invalid && !reduce ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
        transition={{ duration: 0.35 }}
        className="relative"
        onClick={() => input.current?.focus()}
      >
        <input
          ref={input}
          id={id}
          aria-label={label}
          aria-invalid={invalid}
          type={reveal ? 'text' : 'password'}
          inputMode="numeric"
          autoComplete={reveal ? 'one-time-code' : 'current-password'}
          pattern="\d*"
          maxLength={length}
          value={value}
          disabled={disabled}
          onChange={(e) => set(e.target.value)}
          className="peer absolute inset-0 size-full cursor-pointer opacity-0"
        />
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }} aria-hidden>
          {Array.from({ length }, (_, i) => {
            const filled = i < value.length;
            const active = i === Math.min(value.length, length - 1);
            return (
              <div
                key={i}
                className={`grid h-12 place-items-center rounded-[10px] border text-lg font-semibold transition-colors ${
                  invalid ? 'border-error' : active ? 'peer-focus:border-base-content border-base-300' : 'border-base-300'
                } bg-base-100`}
              >
                {filled ? reveal ? value[i] : <span className="bg-base-content size-2.5 rounded-full" /> : null}
              </div>
            );
          })}
        </div>
      </motion.div>
      {keypad && (
        <div className="mt-4 grid grid-cols-3 gap-2" role="group" aria-label="Number pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
            k === '' ? (
              <span key="blank" />
            ) : (
              <button
                key={k}
                type="button"
                disabled={disabled}
                onClick={() => {
                  set(k === 'del' ? value.slice(0, -1) : value + k);
                  input.current?.focus();
                }}
                className="btn btn-ghost bg-base-200/70 hover:bg-base-300 h-12 text-lg font-medium"
                aria-label={k === 'del' ? 'Delete last digit' : k}
              >
                {k === 'del' ? <Delete className="size-5" strokeWidth={1.5} /> : k}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
});
