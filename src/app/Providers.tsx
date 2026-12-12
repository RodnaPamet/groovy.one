"use client";
import { NextIntlClientProvider } from "next-intl";
import { TooltipProvider } from "@inflect/ui/components/ui/tooltip";
import { KeyboardShortcutProvider } from "@/lib/hooks/use-keyboard-shortcut";
import messages from "@/messages/en.json";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
      <KeyboardShortcutProvider>
        <TooltipProvider>{children}</TooltipProvider>
      </KeyboardShortcutProvider>
    </NextIntlClientProvider>
  );
}
