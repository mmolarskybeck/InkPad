import { useEffect, useState } from "react";

export interface MobileKeyboardViewport {
  height: number;
  offsetTop: number;
  bottomInset: number;
}

const MIN_KEYBOARD_OCCLUSION = 24;

export function useMobileKeyboardViewport(isMobile: boolean) {
  const [keyboardViewport, setKeyboardViewport] = useState<MobileKeyboardViewport | null>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!isMobile || !viewport) {
      setKeyboardViewport(null);
      return;
    }

    const updateViewport = () => {
      const height = Math.floor(viewport.height);
      const offsetTop = Math.max(0, Math.round(viewport.offsetTop));
      const occlusion = window.innerHeight - height;
      const bottomInset = Math.max(0, occlusion - offsetTop);

      // Pinch zoom also shrinks the visual viewport. Leave it to the browser.
      if (Math.abs(viewport.scale - 1) > 0.01 || height <= 0 || occlusion <= MIN_KEYBOARD_OCCLUSION) {
        setKeyboardViewport(null);
        return;
      }

      setKeyboardViewport((current) =>
        current?.height === height && current.offsetTop === offsetTop && current.bottomInset === bottomInset
          ? current
          : { height, offsetTop, bottomInset },
      );
    };

    updateViewport();
    viewport.addEventListener("resize", updateViewport);
    viewport.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);

    return () => {
      viewport.removeEventListener("resize", updateViewport);
      viewport.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
    };
  }, [isMobile]);

  return isMobile ? keyboardViewport : null;
}
