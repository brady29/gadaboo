import { createContext, useContext } from "react";
import type { Fold } from "@/lib/use-fold";

/** Whether the agent page's chat list is showing: the shell draws the list, the page has the button that brings it back. */
export const ChatMenuContext = createContext<Fold>({ open: true, phone: false, set: () => {} });
export const useChatMenu = () => useContext(ChatMenuContext);
