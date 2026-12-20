import { useLightOnly } from '../lib/theme.ts';
import { LandingNav } from '../components/landing/LandingNav.tsx';
import { Features, FinalCta, Footer, Hero, HowItWorks, LiveStock, Roles, Showcase, WhatChanges } from '../components/landing/sections.tsx';

export function LandingPage() {
  useLightOnly();
  return (
    <div className="page-backdrop overflow-x-clip">
      <LandingNav />
      <main>
        <Hero />
        <Showcase />
        <HowItWorks />
        <LiveStock />
        <Features />
        <Roles />
        <WhatChanges />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
