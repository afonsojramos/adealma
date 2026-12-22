import { CircleCheckIcon, OctagonXIcon } from "lucide-react";
import { Toaster as Sonner } from "sonner";
import type { ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      // Clear of the action bar that phones show at the bottom.
      mobileOffset={{ bottom: 92 }}
      containerAriaLabel="Notificações"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-lg !border-primary !bg-primary !font-sans !text-sm !text-primary-foreground",
          description: "!text-primary-foreground/75",
          actionButton: "!h-8 !bg-primary-foreground !px-3 !text-sm !text-primary",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
