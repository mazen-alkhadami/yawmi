"use client";

import React, { useCallback, useState } from "react";
import { PwaInstallModal } from "@/components/PwaInstallModal";
import { PermissionsOnboardingModal } from "@/components/PermissionsOnboardingModal";

export function AuthenticatedOnboardingPrompts() {
  const [installDone, setInstallDone] = useState(false);

  const handleInstallDone = useCallback(() => {
    setInstallDone(true);
  }, []);

  return (
    <>
      <PwaInstallModal onDismissOrComplete={handleInstallDone} />
      <PermissionsOnboardingModal ready={installDone} />
    </>
  );
}
