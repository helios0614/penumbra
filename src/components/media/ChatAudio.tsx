import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createAudioController, type AudioController } from "@/application/chat-media/audio-controller";
import { useToast } from "@/components/ui/toast";

const AudioContext = createContext<AudioController | null>(null);
export function ChatAudio({ scope, identities, children, createController = createAudioController }: { scope: string; identities: readonly string[]; children: ReactNode; createController?: () => AudioController }) {
  const [controller] = useState(createController);
  const toast = useToast(`chat-audio:${scope}`);
  const lastVolumeError = useRef<string | null>(null);
  useEffect(() => { controller.activate(); return () => controller.dispose(); }, [controller]);
  useLayoutEffect(() => { controller.stop(); }, [controller, scope]);
  useEffect(() => {
    const active = controller.getState().identity;
    if (active && !identities.includes(active)) controller.stop();
  }, [controller, identities]);
  useEffect(() => {
    const syncVolumeError = () => {
      const error = controller.getState().volumeError;
      if (error && error !== lastVolumeError.current) {
        toast.show({ type: "error", text: error, dedupeKey: "music-volume-error" });
      }
      lastVolumeError.current = error;
    };
    syncVolumeError();
    return controller.subscribe(syncVolumeError);
  }, [controller, toast]);
  return <AudioContext.Provider value={controller}>{children}</AudioContext.Provider>;
}
export function useChatAudio() {
  const controller = useContext(AudioContext);
  const state = useSyncExternalStore(controller?.subscribe ?? noopSubscribe, controller?.getState ?? idleState, controller?.getState ?? idleState);
  return { controller, state };
}
const emptyController = createAudioController();
const idleState = emptyController.getState;
const noopSubscribe = () => () => {};
