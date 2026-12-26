'use client';

import React, { useState } from 'react';
import { AhcsSmartCard } from './AhcsSmartCard';

export function SmartCardInteractive({
  initialTheme = 'navy',
  showControls = true,
}: {
  initialTheme?: 'platinum' | 'navy' | 'emerald';
  showControls?: boolean;
}) {
  const [flipped, setFlipped] = useState(false);

  return (
    <AhcsSmartCard
      variant={initialTheme === 'navy' ? 'dark' : 'light'}
      memberName="Anita Sharma"
      clientId="AHCS-0001-2345"
      status="DEMO"
      validThru="Issued after officer approval"
      photoUrl={null}
      isDemo={true}
      mode="flip"
      flipped={flipped}
      onFlipChange={setFlipped}
      showToolbar={showControls}
    />
  );
}
