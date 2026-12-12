"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useFeedback } from "@/components/shared/feedback-provider";
import { Button } from "@/components/ui/button";
import type { AppDictionary } from "@/i18n/get-dictionary";
import { DataLayerError } from "@/lib/data/rules";
import { driverService } from "@/lib/data/services";
import type { Locale } from "@/types/veyro";

interface VehicleRemoveButtonProps {
  locale: Locale;
  dict: AppDictionary;
  vehicle: { id: string; makeModel: string; scanCount: number };
  disabled?: boolean;
}

export function VehicleRemoveButton({ locale, dict, vehicle, disabled }: VehicleRemoveButtonProps) {
  const router = useRouter();
  const { notify } = useFeedback();
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  const handleConfirmRemove = async () => {
    if (removing) return;
    setRemoving(true);
    try {
      const res = await driverService.removeVehicle(vehicle.id);
      notify({
        tone: "success",
        title: dict.driver.garage.removedToastTitle,
        description:
          res.removedScanCount > 0
            ? dict.driver.garage.removedScansNote.replace(
                "{count}",
                String(res.removedScanCount),
              )
            : vehicle.makeModel,
      });
      router.replace(`/${locale}/driver/vehicles`);
    } catch (err) {
      setRemoving(false);
      notify({
        tone: "error",
        title: dict.states.errorTitle,
        description:
          err instanceof DataLayerError
            ? err.localizedMessage[locale]
            : dict.states.errorDesc,
      });
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || removing}
        onClick={() => setRemoveOpen(true)}
        className="text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)]"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        {dict.driver.garage.removeAction}
      </Button>
      <ConfirmDialog
        open={removeOpen}
        onOpenChange={(open) => {
          if (!removing) setRemoveOpen(open);
        }}
        title={dict.driver.garage.removeConfirmTitle}
        description={
          vehicle.scanCount > 0
            ? dict.driver.garage.removeConfirmWithHistory.replace(
                "{count}",
                String(vehicle.scanCount),
              )
            : dict.driver.garage.removeConfirmNoHistory
        }
        confirmLabel={dict.driver.garage.removeAction}
        cancelLabel={dict.common.cancel}
        destructive
        isPending={removing}
        onConfirm={handleConfirmRemove}
      />
    </>
  );
}
