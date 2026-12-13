import { motion } from 'motion/react';
import { BlurText, ease } from '../motion';

/** Page masthead for the workspace pages: eyebrow, animated serif title, summary and an optional action. */
export default function WorkspaceHeader({ eyebrow, title, children, action }) {
  return <header className="workspace-header">
    <div className="workspace-header-copy">
      <motion.p className="eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }}>{eyebrow}</motion.p>
      <BlurText as="h1" immediate delay={0.08} className="display workspace-title" text={title} />
      <motion.p className="lede" initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.9, ease, delay: 0.35 }}>{children}</motion.p>
    </div>
    {action && <motion.div className="workspace-header-action" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.45 }}>{action}</motion.div>}
  </header>;
}
