import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { ease, landing } from '../../lib/motion.ts';

/** Fades and rises once when it scrolls into view. Static for reduced-motion users. */
export function Reveal({ delay = 0, className, children, ...rest }: HTMLMotionProps<'div'> & { delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: landing.rise }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: landing.duration, ease, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}
