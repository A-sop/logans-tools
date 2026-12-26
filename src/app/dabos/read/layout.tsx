import type { ReactNode } from 'react';

export const metadata = {
  title: 'Daily read — DABOS',
  description: 'Live org read with department stats from the organizing board',
};

/** Pass-through; sketch page covers parent chrome with full-bleed overlay. */
export default function DabosReadSketchLayout({ children }: { children: ReactNode }) {
  return children;
}