import { PenguinLoader } from '@/components/penguin-loader';

/** Shown inside the customer shell while a screen's code loads. */
export default function Loading() {
  return <PenguinLoader size="lg" className="min-h-[55vh]" />;
}
